// The pull request event handling and the data of the Lanemate page. This module receives
// its dependencies, so it imports nothing from Forge and runs under `npm test`:
//   bitbucket  the Bitbucket module (see src/bitbucket.js for its interface)
//   tracking   the tracking module (see src/tracking.js for its interface): the stored pull
//              request records and the once-per-pull-request warnings
// src/index.js passes in the real ones; the tests pass in the in-memory ones.
//
// What stays here is the order of the Bitbucket calls relative to tracking. What a record
// looks like and how records and warning claims are stored is the tracking module's business.

import { NAMED_FILES, describeOverlap, findOverlap, findTickets } from './overlap.js';

// How many records with unknown files one event reads again at most
const MAX_FILE_RETRIES = 5;

export const createLanemate = ({ bitbucket, tracking }) => {
  // The data of the Lanemate page: the tracked pull requests of the repository and the
  // overlapping pairs among them. The page gets its own shape, not the stored records:
  //   pullRequests  [{ prId, title, branch, author, ticket, fileCount, url, overlapsWith }]
  //                 sorted by number. `ticket` is the first ticket key or null, `fileCount` is
  //                 null when the files could not be read yet, `url` is null when Bitbucket
  //                 could not be read, `overlapsWith` lists pull request numbers.
  //   overlaps      [{ first, second, kind, ticket | files, moreFiles }], one per pair, `first`
  //                 being the lower number. For kind 'ticket' the shared `ticket`; for kind
  //                 'files' the first few shared paths in `files` and the number of the rest
  //                 in `moreFiles`.
  const getTrackedPullRequests = async ({ context }) => {
    const repoUuid = context?.extension?.repository?.uuid;
    if (!repoUuid) return { pullRequests: [], overlaps: [] };
    const records = await tracking.openIn(repoUuid);
    // Author names are personal data, so they are read from Bitbucket here and never stored.
    // The state and the address come with the same call.
    const details = await Promise.all(records.map((record) => bitbucket.getDetails(record)));

    const open = [];
    for (const [index, record] of records.entries()) {
      // A record can outlive its pull request when the state could not be read after an
      // update. Such a pull request is left out.
      if (await dropIfClosed(record, details[index])) continue;
      open.push({ record, details: details[index] });
    }
    open.sort((a, b) => a.record.prId - b.record.prId);

    // Overlaps are worked out here from the open records, so they never go stale
    const overlaps = [];
    for (const [index, { record }] of open.entries()) {
      for (const { record: other } of open.slice(index + 1)) {
        const overlap = findOverlap(record, other);
        if (!overlap) continue;
        const pair = { first: record.prId, second: other.prId, kind: overlap.kind };
        overlaps.push(
          overlap.kind === 'ticket'
            ? { ...pair, ticket: overlap.ticket }
            : {
                ...pair,
                files: overlap.files.slice(0, NAMED_FILES),
                moreFiles: Math.max(0, overlap.files.length - NAMED_FILES),
              }
        );
      }
    }

    const pullRequests = open.map(({ record, details: { author, url } }) => ({
      prId: record.prId,
      title: record.title,
      branch: record.branch,
      author: author || 'Unknown',
      ticket: record.tickets[0] ?? null,
      fileCount: record.filesUnknown ? null : record.files.length,
      url,
      overlapsWith: overlaps
        .filter((pair) => pair.first === record.prId || pair.second === record.prId)
        .map((pair) => (pair.first === record.prId ? pair.second : pair.first)),
    }));

    return { pullRequests, overlaps };
  };

  // Runs when a pull request is opened or gets new commits
  const onPullRequest = async (event) => {
    if (event.selfGenerated) return;
    try {
      const pr = event.pullrequest;
      const title = pr.title?.value || '(no title)';
      const branch = pr.source?.branch || '';
      const ref = { workspaceId: event.workspace.uuid, repoId: event.repository.uuid, prId: pr.id };

      // Save first, then compare. When two pull requests arrive at the same moment, the one
      // that saves second is then sure to see the first. `files` is null when Bitbucket can't
      // tell us right now; the tracking module then keeps the last known list.
      const record = await tracking.track({
        ...ref,
        title,
        branch,
        tickets: findTickets(title, branch),
        files: await bitbucket.getChangedFiles(ref),
      });

      // An update can arrive after the pull request was merged or declined
      if (await dropIfClosed(record)) return;

      const others = (await tracking.openIn(record.repoId)).filter((other) => other.key !== record.key);
      let retries = 0;
      for (const other of others) {
        // One failed pair must not stop the others
        try {
          let current = other;
          // The cap keeps one event from fanning out into many Bitbucket calls. The records
          // left over are read again by a later event.
          if (other.filesUnknown && retries < MAX_FILE_RETRIES) {
            retries++;
            current = await retryChangedFiles(other);
            if (!current) continue;
          }
          await handlePair(record, current, pr.author?.displayName);
        } catch (error) {
          console.error('Lanemate: could not handle overlap', record.key, other.key, error);
        }
      }
    } catch (error) {
      console.error('Lanemate: could not process pull request', error);
    }
  };

  // Runs when a pull request is merged or declined
  const onPullRequestClosed = async (event) => {
    try {
      // Nothing about a closed pull request is kept
      await tracking.forget({ repoId: event.repository.uuid, prId: event.pullrequest.id });
    } catch (error) {
      console.error('Lanemate: could not close pull request record', error);
    }
  };

  // ---------- helpers ----------

  // The one place for the rule that only open pull requests keep a record. Returns true, and
  // deletes the record, when Bitbucket says the pull request is no longer open. Call it after
  // every save: if the close event came before the save, Bitbucket already says closed here;
  // if it comes later, it deletes the record itself. An unreadable state counts as open.
  // `details` can be passed when the pull request was just read from Bitbucket anyway.
  const dropIfClosed = async (record, details) => {
    const { state } = details ?? (await bitbucket.getDetails(record));
    if (!state || state === 'OPEN') return false;
    // A record that can't be deleted now is deleted by the next event or page load that
    // meets it. The pull request counts as closed either way.
    await tracking
      .forget(record)
      .catch((error) => console.error('Lanemate: could not delete closed pull request record', record.key, error));
    return true;
  };

  // Posts one warning on each pull request of an overlapping pair, once per pull request.
  // The tracking module decides which of the two still needs its warning, and a comment that
  // could not be posted is tried again on a later update of either pull request.
  const handlePair = async (record, other, recordAuthor) => {
    const overlap = findOverlap(record, other);
    if (!overlap) return;
    const reason = describeOverlap(overlap);

    const by = (name) => (name ? ` by ${name}` : '');
    // The text is written only when the comment is really going to be posted, so the other
    // author's name is only read then
    const writeText = async (target) =>
      target === record
        ? `Lanemate heads-up: this pull request overlaps with #${other.prId}${by((await bitbucket.getDetails(other)).author)} (${reason}). Check with them before merging.`
        : `Lanemate heads-up: pull request #${record.prId}${by(recordAuthor)} overlaps with this one (${reason}).`;

    await tracking.warnEachOnce(record, other, async (target) =>
      bitbucket.postComment(target, await writeText(target))
    );
  };

  // Reads again the files of a record whose files could not be read earlier. Returns the
  // record to compare with, or null when the pull request is no longer open. A failed read
  // leaves the record as it is.
  const retryChangedFiles = async (record) => {
    const files = await bitbucket.getChangedFiles(record);
    if (files === null) return record;

    // Bitbucket was read first, so the record may have changed in the meantime. The tracking
    // module saves the files only when the record is still there and still lacks them.
    const filled = await tracking.fillInFiles(record, files);
    if (!filled) return null;

    // A close event can still arrive between the tracking module's read and its save
    return (await dropIfClosed(filled)) ? null : filled;
  };

  return { onPullRequest, onPullRequestClosed, getTrackedPullRequests };
};
