import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import { describeOverlap, findOverlap, findTickets } from './overlap.js';

const MAX_DIFFSTAT_PAGES = 10;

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

    // If Bitbucket can't tell us the files right now, keep the last known list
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
    for (const other of others) {
      // One failed pair must not stop the others
      try {
        await handlePair(record, other, pr.author?.displayName);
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

// Posts one warning on each pull request of an overlapping pair, once per pair
const handlePair = async (record, other, recordAuthor) => {
  const overlap = findOverlap(record, other);
  if (!overlap) return;
  const reason = describeOverlap(overlap);

  // Warn each pair only once, even if a pull request gets new commits later
  // FAIL_IF_EXISTS makes the claim atomic, so two events arriving at once can't both warn
  const pairKey = `warned:${[record.key, other.key].sort().join(':')}`;
  try {
    await kvs.set(pairKey, true, { keyPolicy: 'FAIL_IF_EXISTS' });
  } catch (error) {
    // KEY_CONFLICT means this pair was already warned
    if (error?.code !== 'KEY_CONFLICT') {
      console.error('Lanemate: could not record warning', pairKey, error);
    }
    return;
  }

  const by = (name) => (name ? ` by ${name}` : '');
  const otherAuthor = await getAuthorName(other);
  await postPrComment(
    record,
    `Lanemate heads-up: this pull request overlaps with #${other.prId}${by(otherAuthor)} (${reason}). Check with them before merging.`
  );
  await postPrComment(
    other,
    `Lanemate heads-up: pull request #${record.prId}${by(recordAuthor)} overlaps with this one (${reason}).`
  );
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

// Returns the changed file paths, or null when Bitbucket can't be read
const getChangedFiles = async (workspaceId, repoId, prId) => {
  const files = new Set();
  try {
    for (let page = 1; page <= MAX_DIFFSTAT_PAGES; page++) {
      const res = await api
        .asApp()
        .requestBitbucket(
          route`/2.0/repositories/${braces(workspaceId)}/${braces(repoId)}/pullrequests/${prId}/diffstat?pagelen=100&page=${page}`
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
    }
  } catch (error) {
    console.error('Lanemate: could not comment on pull request', record.prId, error);
  }
};
