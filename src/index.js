import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';

// Storage keys
const ACTIVE_LIST = 'lanemate-active';
const TICKET_PATTERN = /[A-Z][A-Z0-9]+-\d+/;

const resolver = new Resolver();

// Used by the Jira panel to list open pull requests
resolver.define('getActiveWork', async () => {
  const keys = (await kvs.get(ACTIVE_LIST)) || [];
  const items = [];
  for (const key of keys) {
    const record = await kvs.get(key);
    if (record && record.state === 'OPEN') {
      items.push(record);
    }
  }
  return items;
});

export const handler = resolver.getDefinitions();

// Runs when a pull request is opened or gets new commits
export const onPullRequest = async (event) => {
  try {
    const pr = event.pullrequest;
    const title = pr.title?.value || '(no title)';
    const branch = pr.source?.branch || '';

    const record = {
      key: recordKey(event.repository.uuid, pr.id),
      repoId: event.repository.uuid,
      workspaceId: event.workspace.uuid,
      prId: pr.id,
      title,
      branch,
      author: pr.author?.displayName || 'Unknown',
      ticket: findTicket(`${title} ${branch}`),
      files: await getChangedFiles(event.workspace.uuid, event.repository.uuid, pr.id),
      overlaps: [],
      state: 'OPEN',
    };

    const others = await loadOpenRecords(record.repoId, record.key);
    for (const other of others) {
      const reason = overlapReason(record, other);
      if (!reason) continue;

      record.overlaps = addUnique(record.overlaps, other.prId);
      other.overlaps = addUnique(other.overlaps || [], record.prId);
      await kvs.set(other.key, other);

      // Warn each pair only once, even if a pull request gets new commits later
      const pairKey = `warned:${[record.key, other.key].sort().join('|')}`;
      if (await kvs.get(pairKey)) continue;
      await kvs.set(pairKey, true);

      await postPrComment(
        record,
        `Lanemate heads-up: this pull request overlaps with #${other.prId} by ${other.author} (${reason}). Check with them before merging.`
      );
      await postPrComment(
        other,
        `Lanemate heads-up: pull request #${record.prId} by ${record.author} overlaps with this one (${reason}).`
      );
      if (record.ticket) {
        await postJiraComment(
          record.ticket,
          `Lanemate: pull request #${record.prId} overlaps with #${other.prId} (${reason}).`
        );
      }
    }

    await kvs.set(record.key, record);
    await addToActiveList(record.key);
  } catch (error) {
    console.error('Lanemate: could not process pull request', error);
  }
};

// Runs when a pull request is merged or declined
export const onPullRequestClosed = async (event) => {
  try {
    const key = recordKey(event.repository.uuid, event.pullrequest.id);
    const record = await kvs.get(key);
    if (record) {
      await kvs.set(key, { ...record, state: 'CLOSED' });
    }
    const keys = (await kvs.get(ACTIVE_LIST)) || [];
    await kvs.set(ACTIVE_LIST, keys.filter((k) => k !== key));
  } catch (error) {
    console.error('Lanemate: could not close pull request record', error);
  }
};

// ---------- helpers ----------

const recordKey = (repoId, prId) => `pr:${repoId}:${prId}`;

// Bitbucket UUIDs must be wrapped in braces in API paths
const braces = (id) => (id.startsWith('{') ? id : `{${id}}`);

const findTicket = (text) => {
  const match = text.match(TICKET_PATTERN);
  return match ? match[0] : null;
};

const addUnique = (list, value) => (list.includes(value) ? list : [...list, value]);

const getChangedFiles = async (workspaceId, repoId, prId) => {
  const res = await api
    .asApp()
    .requestBitbucket(
      route`/2.0/repositories/${braces(workspaceId)}/${braces(repoId)}/pullrequests/${prId}/diffstat?pagelen=100`
    );
  if (!res.ok) {
    console.error('Lanemate: could not read changed files', res.status);
    return [];
  }
  const data = await res.json();
  const files = new Set();
  for (const entry of data.values || []) {
    if (entry.new?.path) files.add(entry.new.path);
    if (entry.old?.path) files.add(entry.old.path);
  }
  return [...files];
};

const loadOpenRecords = async (repoId, excludeKey) => {
  const keys = (await kvs.get(ACTIVE_LIST)) || [];
  const records = [];
  for (const key of keys) {
    if (key === excludeKey) continue;
    const record = await kvs.get(key);
    if (record && record.repoId === repoId && record.state === 'OPEN') {
      records.push(record);
    }
  }
  return records;
};

const addToActiveList = async (key) => {
  const keys = (await kvs.get(ACTIVE_LIST)) || [];
  if (!keys.includes(key)) {
    await kvs.set(ACTIVE_LIST, [...keys, key]);
  }
};

// Returns a short reason when two pull requests overlap, otherwise null
const overlapReason = (a, b) => {
  if (a.ticket && a.ticket === b.ticket) {
    return `both work on ${a.ticket}`;
  }
  const shared = a.files.filter((file) => b.files.includes(file));
  if (shared.length === 0) return null;
  const more = shared.length > 3 ? ' and more' : '';
  return `both change ${shared.slice(0, 3).join(', ')}${more}`;
};

const postPrComment = async (record, text) => {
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
};

const postJiraComment = async (issueKey, text) => {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      body: {
        type: 'doc',
        version: 1,
        content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
      },
    }),
  });
  if (!res.ok) {
    console.error('Lanemate: could not comment on Jira issue', issueKey, res.status);
  }
};
