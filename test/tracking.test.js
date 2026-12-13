import test from 'node:test';
import assert from 'node:assert/strict';

import { createTracking } from '../src/tracking.js';
import { createMemoryStorage } from '../test-support/memory-storage.js';

// The tracking module, driven through its interface over the in-memory storage adapter

const REPO = '{repo-1}';
const OTHER_REPO = '{repo-2}';

// The facts of a pull request event, as the caller hands them in
const factsOf = (prId, more = {}) => ({
  repoId: REPO,
  workspaceId: '{workspace-1}',
  prId,
  title: `Change ${prId}`,
  branch: 'feature/change',
  tickets: [],
  files: ['README.md'],
  ...more,
});

// The record the module makes of those facts, without its key
const fieldsOf = (prId, more = {}) => ({ ...factsOf(prId), ticket: null, state: 'OPEN', ...more });

const setup = (options) => {
  const storage = createMemoryStorage(options);
  return { storage, tracking: createTracking(storage) };
};

// Collects the pull requests a warning was posted on
const poster = (answer = () => true) => {
  const posted = [];
  const post = async (target) => {
    posted.push(target.prId);
    return answer(target);
  };
  return { posted, post };
};

// Runs a test step that logs errors on purpose, keeps them out of the test output and
// returns them
const silenced = async (run) => {
  const original = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args);
  try {
    await run();
  } finally {
    console.error = original;
  }
  return logged;
};

// ---------- records ----------

test('a tracked pull request is stored under a key without braces, in the stored format', async () => {
  const { storage, tracking } = setup();
  const record = await tracking.track(factsOf(1, { tickets: ['PROJ-1', 'PROJ-2'] }));
  // This is the format of the data already in storage, so it is written out in full
  assert.deepEqual(record, {
    key: 'pr:repo-1:1',
    repoId: REPO,
    workspaceId: '{workspace-1}',
    prId: 1,
    title: 'Change 1',
    branch: 'feature/change',
    tickets: ['PROJ-1', 'PROJ-2'],
    ticket: 'PROJ-1',
    files: ['README.md'],
    state: 'OPEN',
  });
  assert.deepEqual(storage.keys(), ['pr:repo-1:1']);
  assert.deepEqual(await storage.get('pr:repo-1:1'), record);
  assert.deepEqual(await tracking.openIn(REPO), [record]);
});

test('tracking a pull request again replaces its record', async () => {
  const { storage, tracking } = setup();
  await tracking.track(factsOf(1, { files: null }));
  await tracking.track(factsOf(1, { title: 'New title' }));
  assert.deepEqual(storage.keys(), ['pr:repo-1:1']);
  assert.deepEqual(await tracking.openIn(REPO), [{ key: 'pr:repo-1:1', ...fieldsOf(1, { title: 'New title' }) }]);
});

test('files that could not be read keep the last known list and mark the record', async () => {
  const { tracking } = setup();
  const first = await tracking.track(factsOf(1, { files: null }));
  assert.deepEqual(first, { key: 'pr:repo-1:1', ...fieldsOf(1, { files: [], filesUnknown: true }) });

  await tracking.track(factsOf(1, { files: ['a.js'] }));
  const later = await tracking.track(factsOf(1, { files: null }));
  assert.deepEqual(later, { key: 'pr:repo-1:1', ...fieldsOf(1, { files: ['a.js'], filesUnknown: true }) });
});

test('a forgotten pull request has no record, and forgetting twice is no error', async () => {
  const { storage, tracking } = setup();
  const record = await tracking.track(factsOf(1));
  await tracking.forget(record);
  await tracking.forget({ repoId: REPO, prId: 1 });
  assert.deepEqual(storage.keys(), []);
  assert.deepEqual(await tracking.openIn(REPO), []);
});

test('the open records of a repository leave out other repositories', async () => {
  const { tracking } = setup();
  await tracking.track(factsOf(1));
  await tracking.track(factsOf(2));
  await tracking.track(factsOf(3, { repoId: OTHER_REPO }));
  assert.deepEqual((await tracking.openIn(REPO)).map((record) => record.prId), [1, 2]);
  assert.deepEqual((await tracking.openIn(OTHER_REPO)).map((record) => record.key), ['pr:repo-2:3']);
});

test('the open records are read across pages of storage', async () => {
  const { tracking } = setup({ pageSize: 2 });
  for (const prId of [1, 2, 3, 4, 5]) await tracking.track(factsOf(prId));
  assert.deepEqual((await tracking.openIn(REPO)).map((record) => record.prId), [1, 2, 3, 4, 5]);
});

test('records left by earlier versions are cleaned up when the open records are read', async () => {
  const { storage, tracking } = setup({ pageSize: 2 });
  await tracking.track(factsOf(1));
  // Before 0.1.0-beta.2 a record held the author's name, and a closed one was kept
  await storage.set('pr:repo-1:2', { key: 'pr:repo-1:2', ...fieldsOf(2), author: 'Ada' });
  await storage.set('pr:repo-1:3', { key: 'pr:repo-1:3', ...fieldsOf(3), author: 'Grace', state: 'CLOSED' });
  await storage.set('pr:repo-1:4', { key: 'pr:repo-1:4', ...fieldsOf(4), state: 'CLOSED' });

  const records = await tracking.openIn(REPO);
  assert.deepEqual(records, [
    { key: 'pr:repo-1:1', ...fieldsOf(1) },
    { key: 'pr:repo-1:2', ...fieldsOf(2) },
  ]);
  assert.deepEqual(storage.keys(), ['pr:repo-1:1', 'pr:repo-1:2']);
  assert.deepEqual(await storage.get('pr:repo-1:2'), { key: 'pr:repo-1:2', ...fieldsOf(2) });
});

test('a record saved before `tickets` existed is read in the current shape', async () => {
  const { storage, tracking } = setup();
  const { tickets, ...old } = fieldsOf(1, { ticket: 'PROJ-1' });
  const { tickets: none, ...oldWithoutTicket } = fieldsOf(2);
  await storage.set('pr:repo-1:1', { key: 'pr:repo-1:1', ...old });
  await storage.set('pr:repo-1:2', { key: 'pr:repo-1:2', ...oldWithoutTicket });

  assert.deepEqual(await tracking.openIn(REPO), [
    { key: 'pr:repo-1:1', ...fieldsOf(1, { ticket: 'PROJ-1', tickets: ['PROJ-1'] }) },
    { key: 'pr:repo-1:2', ...fieldsOf(2) },
  ]);
});

test('a clean-up that fails does not stop the read', async () => {
  const storage = createMemoryStorage();
  await storage.set('pr:repo-1:1', { key: 'pr:repo-1:1', ...fieldsOf(1), author: 'Ada' });
  await storage.set('pr:repo-1:2', { key: 'pr:repo-1:2', ...fieldsOf(2), state: 'CLOSED' });
  const failing = async () => {
    throw new Error('storage is down');
  };
  const tracking = createTracking({ ...storage, set: failing, delete: failing });

  let records;
  const logged = await silenced(async () => {
    records = await tracking.openIn(REPO);
  });
  // The name is still left out of what is returned
  assert.deepEqual(records, [{ key: 'pr:repo-1:1', ...fieldsOf(1) }]);
  assert.deepEqual(logged.map((args) => args[0]), [
    'Lanemate: could not remove old author name',
    'Lanemate: could not delete old record',
  ]);
});

// ---------- files read again ----------

test('fresh files are saved into a record whose files were unknown', async () => {
  const { storage, tracking } = setup();
  const record = await tracking.track(factsOf(1, { files: null }));

  const filled = await tracking.fillInFiles(record, ['a.js']);
  assert.deepEqual(filled, { key: 'pr:repo-1:1', ...fieldsOf(1, { files: ['a.js'] }) });
  assert.deepEqual(await storage.get('pr:repo-1:1'), filled);
});

test('fresh files are not saved when the record is gone', async () => {
  const { storage, tracking } = setup();
  const record = await tracking.track(factsOf(1, { files: null }));
  await tracking.forget(record);

  assert.equal(await tracking.fillInFiles(record, ['a.js']), null);
  assert.deepEqual(storage.keys(), []);
});

test('fresh files are not saved when a newer update already filled them in', async () => {
  const { storage, tracking } = setup();
  const stale = await tracking.track(factsOf(1, { files: null }));
  const newer = await tracking.track(factsOf(1, { files: ['newer.js'] }));

  assert.deepEqual(await tracking.fillInFiles(stale, ['a.js']), newer);
  assert.deepEqual(await storage.get('pr:repo-1:1'), newer);
});

test('fresh files are not saved into a record of an earlier version that is not open', async () => {
  const { storage, tracking } = setup();
  const old = { key: 'pr:repo-1:1', ...fieldsOf(1, { files: [], filesUnknown: true, state: 'CLOSED' }) };
  await storage.set(old.key, old);

  assert.equal(await tracking.fillInFiles(old, ['a.js']), null);
  assert.deepEqual(await storage.get(old.key), old);
});

test('saving fresh files drops the author name of an earlier version', async () => {
  const { storage, tracking } = setup();
  const old = { key: 'pr:repo-1:1', ...fieldsOf(1, { files: [], filesUnknown: true }), author: 'Ada' };
  await storage.set(old.key, old);

  await tracking.fillInFiles(old, ['a.js']);
  assert.deepEqual(await storage.get(old.key), { key: 'pr:repo-1:1', ...fieldsOf(1, { files: ['a.js'] }) });
});

// ---------- warnings ----------

const pair = async (tracking) => [await tracking.track(factsOf(1)), await tracking.track(factsOf(2))];

test('each pull request of a pair is warned once, the first one given first', async () => {
  const { storage, tracking } = setup();
  const [one, two] = await pair(tracking);
  const { posted, post } = poster();

  await tracking.warnEachOnce(two, one, post);
  assert.deepEqual(posted, [2, 1]);
  // Whichever pull request the next event is about, nobody is warned again
  await tracking.warnEachOnce(two, one, post);
  await tracking.warnEachOnce(one, two, post);
  assert.deepEqual(posted, [2, 1]);
  assert.deepEqual(storage.keys().filter((key) => key.startsWith('warned:')), [
    'warned:pr:repo-1:1:pr:repo-1:2:1',
    'warned:pr:repo-1:1:pr:repo-1:2:2',
  ]);
});

test('a pull request is warned once for every pair it is in', async () => {
  const { tracking } = setup();
  const [one, two] = await pair(tracking);
  const three = await tracking.track(factsOf(3));
  const { posted, post } = poster();

  await tracking.warnEachOnce(two, one, post);
  await tracking.warnEachOnce(three, one, post);
  await tracking.warnEachOnce(three, two, post);
  assert.deepEqual(posted, [2, 1, 3, 1, 3, 2]);
});

test('a warning that was not posted is tried again, and the posted one is not repeated', async () => {
  const { storage, tracking } = setup();
  const [one, two] = await pair(tracking);
  let failing = true;
  const { posted, post } = poster((target) => !(failing && target.prId === 2));

  await tracking.warnEachOnce(two, one, post);
  assert.deepEqual(posted, [2, 1]);
  assert.deepEqual(storage.keys().filter((key) => key.startsWith('warned:')), ['warned:pr:repo-1:1:pr:repo-1:2:1']);

  failing = false;
  await tracking.warnEachOnce(one, two, post);
  assert.deepEqual(posted, [2, 1, 2]);
  await tracking.warnEachOnce(one, two, post);
  assert.deepEqual(posted, [2, 1, 2]);
});

test('a post that throws counts as not posted and does not stop the other warning', async () => {
  const { storage, tracking } = setup();
  const [one, two] = await pair(tracking);
  const posted = [];
  const post = async (target) => {
    if (target.prId === 2) throw new Error('no text');
    posted.push(target.prId);
    return true;
  };

  const logged = await silenced(() => tracking.warnEachOnce(two, one, post));
  assert.deepEqual(posted, [1]);
  assert.deepEqual(logged.map((args) => args.slice(0, 2)), [
    ['Lanemate: could not write warning', 'warned:pr:repo-1:1:pr:repo-1:2:2'],
  ]);
  assert.deepEqual(storage.keys().filter((key) => key.startsWith('warned:')), ['warned:pr:repo-1:1:pr:repo-1:2:1']);
});

test('a pair with the per-pair key of an earlier version is not warned again', async () => {
  const { storage, tracking } = setup();
  const [one, two] = await pair(tracking);
  await storage.set('warned:pr:repo-1:1:pr:repo-1:2', true);
  const { posted, post } = poster();

  await tracking.warnEachOnce(one, two, post);
  await tracking.warnEachOnce(two, one, post);
  assert.deepEqual(posted, []);
  assert.deepEqual(storage.keys().filter((key) => key.startsWith('warned:')), ['warned:pr:repo-1:1:pr:repo-1:2']);
});

test('two events warning the same pair at the same moment post one warning per pull request', async () => {
  const { tracking } = setup();
  const [one, two] = await pair(tracking);
  const { posted, post } = poster();

  await Promise.all([tracking.warnEachOnce(one, two, post), tracking.warnEachOnce(two, one, post)]);
  assert.deepEqual([...posted].sort(), [1, 2]);
});

test('a claim that cannot be stored posts nothing and does not throw', async () => {
  const storage = createMemoryStorage();
  const tracking = createTracking({
    ...storage,
    set: async (key, value, options) => {
      if (options?.keyPolicy) throw new Error('storage is down');
      return storage.set(key, value, options);
    },
  });
  const [one, two] = await pair(tracking);
  const { posted, post } = poster();

  const logged = await silenced(() => tracking.warnEachOnce(one, two, post));
  assert.deepEqual(posted, []);
  assert.deepEqual(logged.map((args) => args[0]), ['Lanemate: could not record warning', 'Lanemate: could not record warning']);
});
