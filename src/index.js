import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import { describeOverlap, findOverlap, findTickets } from './overlap.js';

const DIFFSTAT_PAGE_LENGTH = 100;
const MAX_DIFFSTAT_PAGES = 10;
// How many records with unknown files one event reads again at most
const MAX_FILE_RETRIES = 5;

const resolver = new Resolver();

// Used by the Lanemate repository page to list the repository's open pull requests
resolver.define('getActiveWork', async ({ context }) => {
  const repoUuid = context?.extension?.repository?.uuid;
  if (!repoUuid) return [];
  const items = await loadOpenRecords(repoUuid);
  // Author names are personal data, so they are read from Bitbucket here and never stored
  const authors = await Promise.all(items.map((item) => getAuthorName(item)));
  // Overlaps are worked out here from the open records, so they never go stale
  return items
    .map((item, index) => ({
      ...item,
      author: authors[index] || 'Unknown',
      overlaps: items
        .filter((other) => other.key !== item.key && findOverlap(item, other))
        .map((other) => other.prId),
    }))
    .sort((a, b) => a.prId - b.prId);
});

export const handler = resolver.getDefinitions();

// Runs when a pull request is opened or gets new commits
export const onPullRequest = async (event) => {
  if (event.selfGenerated) return;
  try {
    const pr = event.pullrequest;
    const title = pr.title?.value || '(no title)';
    const branch = pr.source?.branch || '';
    const key = recordKey(event.repository.uuid, pr.id);
    const previous = await kvs.get(key);

    // If Bitbucket can't tell us the files right now, keep the last known list and mark the
    // record, so the files are read again when another pull request is compared with it
    const files = await getChangedFiles(event.workspace.uuid, event.repository.uuid, pr.id);
    const tickets = findTickets(title, branch);

    const record = {
      key,
      repoId: event.repository.uuid,
      workspaceId: event.workspace.uuid,
      prId: pr.id,
      title,
      branch,
      // Every key counts for overlaps. The page shows the first one.
      tickets,
      ticket: tickets[0] ?? null,
      files: files ?? previous?.files ?? [],
      state: 'OPEN',
    };
    if (files === null) record.filesUnknown = true;

    // Save first, then compare. When two pull requests arrive at the same moment, the one
    // that saves second is then sure to see the first.
    await kvs.set(record.key, record);

    // An update can arrive after the pull request was merged or declined. The state is read
    // after the save: if the close event came first, Bitbucket already says closed here; if
    // it comes later, it deletes the record itself. An unreadable state counts as open.
    const state = await getPullRequestState(record);
    if (state && state !== 'OPEN') {
      await kvs.delete(record.key);
      return;
    }

    const others = (await loadOpenRecords(record.repoId)).filter((other) => other.key !== key);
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
export const onPullRequestClosed = async (event) => {
  try {
    const key = recordKey(event.repository.uuid, event.pullrequest.id);
    // Nothing about a closed pull request is kept. The "warned" pair keys stay, and they
    // hold only repository and pull request ids.
    await kvs.delete(key);
  } catch (error) {
    console.error('Lanemate: could not close pull request record', error);
  }
};

// ---------- helpers ----------

// Storage keys may only contain a-z A-Z 0-9 : . _ - # and spaces, so the braces come off
const unbrace = (id) => id.replace(/[{}]/g, '');
const repoPrefix = (repoId) => `pr:${unbrace(repoId)}:`;
const recordKey = (repoId, prId) => `${repoPrefix(repoId)}${prId}`;

// Bitbucket UUIDs must be wrapped in braces in API paths
const braces = (id) => (id.startsWith('{') ? id : `{${id}}`);

// Posts one warning on each pull request of an overlapping pair, once per pull request
const handlePair = async (record, other, recordAuthor) => {
  const overlap = findOverlap(record, other);
  if (!overlap) return;
  const reason = describeOverlap(overlap);

  const pairKey = `warned:${[record.key, other.key].sort().join(':')}`;
  // Earlier versions kept one key per pair, set before the comments were posted. Such a
  // pair counts as warned on both sides, so nobody gets a second warning after an upgrade.
  if ((await kvs.get(pairKey)) !== undefined) return;

  const by = (name) => (name ? ` by ${name}` : '');
  // The other author's name is only read when this comment is really going to be posted
  await warnOnce(
    `${pairKey}:${record.prId}`,
    record,
    async () =>
      `Lanemate heads-up: this pull request overlaps with #${other.prId}${by(await getAuthorName(other))} (${reason}). Check with them before merging.`
  );
  await warnOnce(
    `${pairKey}:${other.prId}`,
    other,
    async () => `Lanemate heads-up: pull request #${record.prId}${by(recordAuthor)} overlaps with this one (${reason}).`
  );
};

// Posts one warning on one pull request of a pair, unless that pull request already has it.
// The claim is kept only when the comment was posted, so a failed comment is retried on a
// later update of either pull request.
const warnOnce = async (claimKey, target, writeText) => {
  // FAIL_IF_EXISTS makes the claim atomic, so two events arriving at once can't both warn
  try {
    await kvs.set(claimKey, true, { keyPolicy: 'FAIL_IF_EXISTS' });
  } catch (error) {
    // KEY_CONFLICT means this pull request was already warned about the pair
    if (error?.code !== 'KEY_CONFLICT') {
      console.error('Lanemate: could not record warning', claimKey, error);
    }
    return;
  }

  let posted = false;
  try {
    posted = await postPrComment(target, await writeText());
  } catch (error) {
    console.error('Lanemate: could not write warning', claimKey, error);
  }
  if (posted) return;

  // Give the claim back so the next update tries again. If this fails the claim stays and
  // this pull request is not warned about the pair.
  try {
    await kvs.delete(claimKey);
  } catch (error) {
    console.error('Lanemate: could not release warning claim', claimKey, error);
  }
};

// Reads the author's display name from Bitbucket, or returns null when it can't be read
const getAuthorName = async (record) => {
  try {
    const res = await api
      .asApp()
      .requestBitbucket(
        route`/2.0/repositories/${braces(record.workspaceId)}/${braces(record.repoId)}/pullrequests/${record.prId}?fields=author.display_name`
      );
    if (!res.ok) {
      console.error('Lanemate: could not read pull request author', record.prId, res.status);
      return null;
    }
    return (await res.json()).author?.display_name || null;
  } catch (error) {
    console.error('Lanemate: could not read pull request author', record.prId, error);
    return null;
  }
};

// Reads the pull request's state from Bitbucket (OPEN, MERGED, DECLINED or SUPERSEDED),
// or returns null when it can't be read
const getPullRequestState = async (record) => {
  try {
    const res = await api
      .asApp()
      .requestBitbucket(
        route`/2.0/repositories/${braces(record.workspaceId)}/${braces(record.repoId)}/pullrequests/${record.prId}?fields=state`
      );
    if (!res.ok) {
      console.error('Lanemate: could not read pull request state', record.prId, res.status);
      return null;
    }
    return (await res.json()).state || null;
  } catch (error) {
    console.error('Lanemate: could not read pull request state', record.prId, error);
    return null;
  }
};

// Reads again the files of a record whose files could not be read earlier. Returns the record
// to compare with, or null when the pull request is no longer open. A failed read leaves the
// record as it is.
const retryChangedFiles = async (record) => {
  const files = await getChangedFiles(record.workspaceId, record.repoId, record.prId);
  if (files === null) return record;

  // The stored record is read again just before saving: a close event may have deleted it,
  // or a newer update may have replaced it while Bitbucket was being read
  const stored = await kvs.get(record.key);
  if (!stored || stored.state !== 'OPEN') return null;
  // Records saved before 0.1.0-beta.2 held the author's name
  const { author, filesUnknown, ...rest } = stored;
  if (!filesUnknown) return rest;

  const fresh = { ...rest, files };
  await kvs.set(fresh.key, fresh);

  // A close event can still arrive between the read above and the save. As in
  // onPullRequest, the state is read after the save so a closed pull request can't come back.
  const state = await getPullRequestState(fresh);
  if (state && state !== 'OPEN') {
    await kvs.delete(fresh.key);
    return null;
  }
  return fresh;
};

// Returns the changed file paths, or null when Bitbucket can't be read
const getChangedFiles = async (workspaceId, repoId, prId) => {
  const files = new Set();
  try {
    for (let page = 1; page <= MAX_DIFFSTAT_PAGES; page++) {
      const res = await api
        .asApp()
        .requestBitbucket(
          route`/2.0/repositories/${braces(workspaceId)}/${braces(repoId)}/pullrequests/${prId}/diffstat?pagelen=${DIFFSTAT_PAGE_LENGTH}&page=${page}`
        );
      if (!res.ok) {
        console.error('Lanemate: could not read changed files', prId, res.status);
        return null;
      }
      const data = await res.json();
      for (const entry of data.values || []) {
        if (entry.new?.path) files.add(entry.new.path);
        if (entry.old?.path) files.add(entry.old.path);
      }
      if (!data.next) break;
      if (page === MAX_DIFFSTAT_PAGES) {
        // Bitbucket has more pages than Lanemate reads. The rest of the files is not compared.
        console.warn('Lanemate: changed files of pull request', prId, 'cut off at', files.size, 'files');
      }
    }
  } catch (error) {
    console.error('Lanemate: could not read changed files', prId, error);
    return null;
  }
  return [...files];
};

// Reads every open pull request record of a repository. A prefix query replaces the old
// shared "active" list, which two events arriving at once could overwrite.
const loadOpenRecords = async (repoId) => {
  const records = [];
  let cursor;
  do {
    let query = kvs.query().where('key', WhereConditions.beginsWith(repoPrefix(repoId))).limit(100);
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany();
    for (const { key, value } of page.results) {
      if (value && value.state === 'OPEN') {
        // Records saved before 0.1.0-beta.2 held the author's name
        const { author, ...record } = value;
        if ('author' in value) {
          // Rewrite the stored record without the name. A plain set is enough here: only
          // records from before 0.1.0-beta.2 have the field, and every save since then writes
          // the record without it, so this runs once per old record. In that one moment a
          // close event or an update of the same pull request could be overwritten.
          // A failed rewrite must not stop the read; the next read tries again.
          await kvs
            .set(key, record)
            .catch((error) => console.error('Lanemate: could not remove old author name', key, error));
        }
        records.push(record);
      } else {
        // Records of closed pull requests left over from before 0.1.0-beta.2
        await kvs.delete(key).catch((error) => console.error('Lanemate: could not delete old record', key, error));
      }
    }
    cursor = page.nextCursor;
  } while (cursor);
  return records;
};

// Posts a comment on a pull request. Returns true when Bitbucket accepted it, false otherwise.
const postPrComment = async (record, text) => {
  try {
    const res = await api
      .asApp()
      .requestBitbucket(
        route`/2.0/repositories/${braces(record.workspaceId)}/${braces(record.repoId)}/pullrequests/${record.prId}/comments`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: { raw: text } }),
        }
      );
    if (!res.ok) {
      console.error('Lanemate: could not comment on pull request', record.prId, res.status);
      return false;
    }
    return true;
  } catch (error) {
    console.error('Lanemate: could not comment on pull request', record.prId, error);
    return false;
  }
};
