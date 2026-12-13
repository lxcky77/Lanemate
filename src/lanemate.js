// The pull request event handling and the data for the Lanemate page. This module receives
// its dependencies, so it imports nothing from Forge and runs under `npm test`:
//   bitbucket  the Bitbucket module (see src/bitbucket.js for its interface)
//   tracking   the tracking module (see src/tracking.js for its interface): the stored pull
//              request records and the once-per-pull-request warnings
// src/index.js passes in the real ones; the tests pass in the in-memory ones.
//
// What stays here is the order of the Bitbucket calls relative to tracking. How records and
// warning claims are stored is the tracking module's business.

import { describeOverlap, findOverlap, findTickets } from './overlap.js';

// How many records with unknown files one event reads again at most
const MAX_FILE_RETRIES = 5;

export const createLanemate = ({ bitbucket, tracking }) => {
  // Used by the Lanemate repository page to list the repository's open pull requests
  const getActiveWork = async ({ context }) => {
    const repoUuid = context?.extension?.repository?.uuid;
    if (!repoUuid) return [];
    const records = await tracking.openIn(repoUuid);
    // Author names are personal data, so they are read from Bitbucket here and never stored.
    // The state comes with the same call.
    const details = await Promise.all(records.map((record) => bitbucket.getAuthorAndState(record)));

    const items = [];
    for (const [index, record] of records.entries()) {
      const { author, state } = details[index];
      // A record can outlive its pull request when the state could not be read after an
      // update. Such a pull request is left out and its record deleted. An unreadable state
      // counts as open.
      if (state && state !== 'OPEN') {
        await tracking
          .forget(record)
          .catch((error) => console.error('Lanemate: could not delete closed pull request record', record.key, error));
        continue;
      }
      items.push({ ...record, author: author || 'Unknown' });
    }

    // Overlaps are worked out here from the open records, so they never go stale
    return items
      .map((item) => ({
        ...item,
        overlaps: items
          .filter((other) => other.key !== item.key && findOverlap(item, other))
          .map((other) => other.prId),
      }))
      .sort((a, b) => a.prId - b.prId);
  };

  // Runs when a pull request is opened or gets new commits
  const onPullRequest = async (event) => {
    if (event.selfGenerated) return;
    try {
      const pr = event.pullrequest;
      const title = pr.title?.value || '(no title)';
      const branch = pr.source?.branch || '';
      const ref = { workspaceId: event.workspace.uuid, repoId: event.repository.uuid, prId: pr.id };
      const previous = await tracking.get(ref);

      // If Bitbucket can't tell us the files right now, keep the last known list and mark the
      // record, so the files are read again when another pull request is compared with it
      const files = await bitbucket.getChangedFiles(ref);
      const tickets = findTickets(title, branch);

      const fields = {
        repoId: ref.repoId,
        workspaceId: ref.workspaceId,
        prId: ref.prId,
        title,
        branch,
        // Every key counts for overlaps. The page shows the first one.
        tickets,
        ticket: tickets[0] ?? null,
        files: files ?? previous?.files ?? [],
        state: 'OPEN',
      };
      if (files === null) fields.filesUnknown = true;

      // Save first, then compare. When two pull requests arrive at the same moment, the one
      // that saves second is then sure to see the first.
      const record = await tracking.track(fields);

      // An update can arrive after the pull request was merged or declined. The state is read
      // after the save: if the close event came first, Bitbucket already says closed here; if
      // it comes later, it deletes the record itself. An unreadable state counts as open.
      const state = await bitbucket.getState(record);
      if (state && state !== 'OPEN') {
        await tracking.forget(record);
        return;
      }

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
        ? `Lanemate heads-up: this pull request overlaps with #${other.prId}${by(await bitbucket.getAuthorName(other))} (${reason}). Check with them before merging.`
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
    if (!filled.saved) return filled.record;

    // A close event can still arrive between the tracking module's read and its save. As in
    // onPullRequest, the state is read after the save so a closed pull request can't come back.
    const state = await bitbucket.getState(filled.record);
    if (state && state !== 'OPEN') {
      await tracking.forget(filled.record);
      return null;
    }
    return filled.record;
  };

  return { onPullRequest, onPullRequestClosed, getActiveWork };
};
