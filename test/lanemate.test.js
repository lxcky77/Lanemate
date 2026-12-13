import test from 'node:test';
import assert from 'node:assert/strict';

import { createLanemate } from '../src/lanemate.js';
import { createTracking } from '../src/tracking.js';
import { createMemoryBitbucket } from '../test-support/memory-bitbucket.js';
import { createMemoryStorage } from '../test-support/memory-storage.js';

// The pull request event handling, driven through the in-memory adapters

const WORKSPACE = '{workspace-1}';
const REPO = '{repo-1}';

// `wrap` lets a test put something between the tracking module and the storage
const setup = ({ wrap = (storage) => storage } = {}) => {
  const bitbucket = createMemoryBitbucket();
  const storage = createMemoryStorage();
  const tracking = createTracking(wrap(storage));
  const lanemate = createLanemate({ bitbucket, tracking });

  // Puts a pull request into the fake Bitbucket and returns the event Bitbucket sends for it
  const pullRequest = (prId, { files = [], author, title = `Change ${prId}`, branch = 'feature/change', state } = {}) => {
    bitbucket.addPullRequest({ workspaceId: WORKSPACE, repoId: REPO, prId, files, author, state });
    return {
      workspace: { uuid: WORKSPACE },
      repository: { uuid: REPO },
      pullrequest: { id: prId, title: { value: title }, source: { branch }, author: { displayName: author } },
    };
  };
  const ref = (prId) => ({ workspaceId: WORKSPACE, repoId: REPO, prId });
  const page = () => lanemate.getActiveWork({ context: { extension: { repository: { uuid: REPO } } } });

  // What Lanemate tracks now, read through the tracking module. How records and warnings are
  // stored is pinned in test/tracking.test.js, not here.
  const records = () => tracking.openIn(REPO);
  const tracked = async () => (await records()).map((record) => record.prId);

  return { bitbucket, lanemate, pullRequest, ref, page, records, tracked };
};

const WARNING_ON_2 =
  'Lanemate heads-up: this pull request overlaps with #1 by Ada (both change README.md). Check with them before merging.';
const WARNING_ON_1 = 'Lanemate heads-up: pull request #2 by Grace overlaps with this one (both change README.md).';

// ---------- warnings ----------

test('two pull requests that change the same file get one warning each', async () => {
  const { bitbucket, lanemate, pullRequest } = setup();
  await lanemate.onPullRequest(pullRequest(1, { files: ['README.md', 'src/a.js'], author: 'Ada' }));
  assert.deepEqual(bitbucket.comments, []);

  await lanemate.onPullRequest(pullRequest(2, { files: ['README.md'], author: 'Grace' }));
  assert.deepEqual(bitbucket.commentsOn(1), [WARNING_ON_1]);
  assert.deepEqual(bitbucket.commentsOn(2), [WARNING_ON_2]);
});

test('two pull requests on the same ticket get one warning each', async () => {
  const { bitbucket, lanemate, pullRequest } = setup();
  await lanemate.onPullRequest(pullRequest(1, { files: ['a.js'], author: 'Ada', branch: 'feature/PROJ-7-a' }));
  await lanemate.onPullRequest(pullRequest(2, { files: ['b.js'], author: 'Grace', title: 'PROJ-7 Add b' }));
  assert.deepEqual(bitbucket.commentsOn(1), [
    'Lanemate heads-up: pull request #2 by Grace overlaps with this one (both work on PROJ-7).',
  ]);
  assert.deepEqual(bitbucket.commentsOn(2), [
    'Lanemate heads-up: this pull request overlaps with #1 by Ada (both work on PROJ-7). Check with them before merging.',
  ]);
});

test('pull requests that do not overlap get no warning', async () => {
  const { bitbucket, lanemate, pullRequest } = setup();
  await lanemate.onPullRequest(pullRequest(1, { files: ['a.js'], author: 'Ada' }));
  await lanemate.onPullRequest(pullRequest(2, { files: ['b.js'], author: 'Grace' }));
  assert.deepEqual(bitbucket.comments, []);
});

test('a second update of the same pull request brings no further warnings', async () => {
  const { bitbucket, lanemate, pullRequest } = setup();
  const first = pullRequest(1, { files: ['README.md'], author: 'Ada' });
  const second = pullRequest(2, { files: ['README.md'], author: 'Grace' });
  await lanemate.onPullRequest(first);
  await lanemate.onPullRequest(second);

  await lanemate.onPullRequest(second);
  await lanemate.onPullRequest(first);
  assert.deepEqual(bitbucket.commentsOn(1), [WARNING_ON_1]);
  assert.deepEqual(bitbucket.commentsOn(2), [WARNING_ON_2]);
});

test('a warning that could not be posted is posted on the next update', async () => {
  const { bitbucket, lanemate, pullRequest } = setup();
  const first = pullRequest(1, { files: ['README.md'], author: 'Ada' });
  const second = pullRequest(2, { files: ['README.md'], author: 'Grace' });
  await lanemate.onPullRequest(first);

  // The comment on #2 is posted first, so that is the one that fails
  bitbucket.failNext('postComment');
  await lanemate.onPullRequest(second);
  assert.deepEqual(bitbucket.commentsOn(1), [WARNING_ON_1]);
  assert.deepEqual(bitbucket.commentsOn(2), []);

  await lanemate.onPullRequest(second);
  assert.deepEqual(bitbucket.commentsOn(1), [WARNING_ON_1]);
  assert.deepEqual(bitbucket.commentsOn(2), [WARNING_ON_2]);
});

test('when both warnings fail they are both posted on the next update, and never twice', async () => {
  const { bitbucket, lanemate, pullRequest } = setup();
  const first = pullRequest(1, { files: ['README.md'], author: 'Ada' });
  const second = pullRequest(2, { files: ['README.md'], author: 'Grace' });
  await lanemate.onPullRequest(first);

  bitbucket.failNext('postComment', 2);
  await lanemate.onPullRequest(second);
  assert.deepEqual(bitbucket.comments, []);

  await lanemate.onPullRequest(second);
  await lanemate.onPullRequest(first);
  await lanemate.onPullRequest(second);
  assert.deepEqual(bitbucket.commentsOn(1), [WARNING_ON_1]);
  assert.deepEqual(bitbucket.commentsOn(2), [WARNING_ON_2]);
});

// Storage that answers after a number of turns of the event loop that differs from call to
// call, so two events running at once interleave differently for every seed
const jittered = (seed) => (storage) => {
  let state = seed;
  const pause = async () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    for (let turns = (state >> 16) % 4; turns > 0; turns--) await new Promise((resolve) => setImmediate(resolve));
  };
  const slow = (operation) => async (...args) => {
    await pause();
    const result = await storage[operation](...args);
    await pause();
    return result;
  };
  return { get: slow('get'), set: slow('set'), delete: slow('delete'), queryPrefix: slow('queryPrefix') };
};

test('two overlapping pull requests arriving at the same moment get one warning each', async () => {
  const { bitbucket, lanemate, pullRequest } = setup();
  await Promise.all([
    lanemate.onPullRequest(pullRequest(1, { files: ['README.md'], author: 'Ada' })),
    lanemate.onPullRequest(pullRequest(2, { files: ['README.md'], author: 'Grace' })),
  ]);
  assert.equal(bitbucket.commentsOn(1).length, 1);
  assert.equal(bitbucket.commentsOn(2).length, 1);
  assert.match(bitbucket.commentsOn(1)[0], /#2 by Grace/);
  assert.match(bitbucket.commentsOn(2)[0], /#1 by Ada/);
});

test('pull requests arriving at the same moment get one warning per pair, however the events interleave', async () => {
  for (let seed = 1; seed <= 40; seed++) {
    const { bitbucket, lanemate, pullRequest } = setup({ wrap: jittered(seed) });
    await Promise.all(
      [1, 2, 3].map((prId) => lanemate.onPullRequest(pullRequest(prId, { files: ['README.md'], author: `Author ${prId}` })))
    );
    for (const prId of [1, 2, 3]) {
      const others = [1, 2, 3].filter((other) => other !== prId);
      const about = bitbucket.commentsOn(prId).map((text) => Number(text.match(/#(\d+)/)[1]));
      assert.deepEqual(about.sort(), others, `seed ${seed}, pull request #${prId}`);
    }
  }
});

test('an event the app caused itself is ignored', async () => {
  const { bitbucket, lanemate, pullRequest, tracked } = setup();
  await lanemate.onPullRequest({ ...pullRequest(1, { files: ['README.md'] }), selfGenerated: true });
  assert.deepEqual(await tracked(), []);
  assert.deepEqual(bitbucket.calls, []);
});

// ---------- records ----------

test('an open pull request is tracked without the author name', async () => {
  const { lanemate, pullRequest, records } = setup();
  await lanemate.onPullRequest(
    pullRequest(1, { files: ['README.md'], author: 'Ada', title: 'PROJ-1 Add login', branch: 'feature/login' })
  );
  const [{ key, ...record }] = await records();
  assert.deepEqual(record, {
    repoId: REPO,
    workspaceId: WORKSPACE,
    prId: 1,
    title: 'PROJ-1 Add login',
    branch: 'feature/login',
    tickets: ['PROJ-1'],
    ticket: 'PROJ-1',
    files: ['README.md'],
    state: 'OPEN',
  });
  assert.equal(JSON.stringify(await records()).includes('Ada'), false);
});

test('an update for a merged pull request leaves no record and no warning', async () => {
  const { bitbucket, lanemate, pullRequest, tracked } = setup();
  await lanemate.onPullRequest(pullRequest(1, { files: ['README.md'], author: 'Ada' }));
  await lanemate.onPullRequest(pullRequest(2, { files: ['README.md'], author: 'Grace', state: 'MERGED' }));
  assert.deepEqual(await tracked(), [1]);
  assert.deepEqual(bitbucket.comments, []);
});

test('a merged or declined pull request loses its record', async () => {
  const { lanemate, pullRequest, tracked } = setup();
  const event = pullRequest(1, { files: ['README.md'], author: 'Ada' });
  await lanemate.onPullRequest(event);
  assert.deepEqual(await tracked(), [1]);

  await lanemate.onPullRequestClosed(event);
  assert.deepEqual(await tracked(), []);
});

test('files that could not be read are read again when another pull request arrives', async () => {
  const { bitbucket, lanemate, pullRequest, records } = setup();
  bitbucket.failNext('getChangedFiles');
  await lanemate.onPullRequest(pullRequest(1, { files: ['README.md'], author: 'Ada' }));
  assert.deepEqual((await records())[0].files, []);
  assert.equal((await records())[0].filesUnknown, true);

  await lanemate.onPullRequest(pullRequest(2, { files: ['README.md'], author: 'Grace' }));
  const [first] = await records();
  assert.deepEqual(first.files, ['README.md']);
  assert.equal('filesUnknown' in first, false);
  assert.deepEqual(bitbucket.commentsOn(1), [WARNING_ON_1]);
  assert.deepEqual(bitbucket.commentsOn(2), [WARNING_ON_2]);
});

test('a late update after the close event leaves no record and no warning', async () => {
  const { bitbucket, lanemate, pullRequest, ref, tracked } = setup();
  await lanemate.onPullRequest(pullRequest(1, { files: ['README.md'], author: 'Ada' }));
  const event = pullRequest(2, { files: ['README.md'], author: 'Grace' });
  await lanemate.onPullRequest(event);
  const commentsBefore = bitbucket.comments.length;

  bitbucket.updatePullRequest(ref(2), { state: 'MERGED' });
  await lanemate.onPullRequestClosed(event);
  // The update was sent before the merge and arrives after the close event
  await lanemate.onPullRequest(event);
  assert.deepEqual(await tracked(), [1]);
  assert.equal(bitbucket.comments.length, commentsBefore);
});

test('a pull request closed while its files are read again does not come back', async () => {
  const { bitbucket, lanemate, pullRequest, ref, tracked } = setup();
  bitbucket.failNext('getChangedFiles');
  await lanemate.onPullRequest(pullRequest(1, { files: ['README.md'], author: 'Ada' }));
  // #1 is merged, and its close event has not arrived yet
  bitbucket.updatePullRequest(ref(1), { state: 'MERGED' });

  await lanemate.onPullRequest(pullRequest(2, { files: ['README.md'], author: 'Grace' }));
  assert.deepEqual(await tracked(), [2]);
  assert.deepEqual(bitbucket.comments, []);
});

test('a closed pull request whose record cannot be deleted still gets no warning', async (t) => {
  const failing = (storage) => ({
    ...storage,
    delete: async () => {
      throw new Error('storage is down');
    },
  });
  const { bitbucket, lanemate, pullRequest } = setup({ wrap: failing });
  const errors = t.mock.method(console, 'error', () => {});
  await lanemate.onPullRequest(pullRequest(1, { files: ['README.md'], author: 'Ada' }));
  await lanemate.onPullRequest(pullRequest(2, { files: ['README.md'], author: 'Grace', state: 'DECLINED' }));
  assert.deepEqual(bitbucket.comments, []);
  assert.equal(errors.mock.calls[0].arguments[0], 'Lanemate: could not delete closed pull request record');
});

// ---------- the Lanemate page ----------

test('the page lists open pull requests with author and overlaps, and drops one that is no longer open', async () => {
  const { bitbucket, lanemate, pullRequest, ref, page, tracked } = setup();
  await lanemate.onPullRequest(pullRequest(2, { files: ['README.md'], author: 'Grace' }));
  await lanemate.onPullRequest(pullRequest(1, { files: ['README.md'], author: 'Ada', branch: 'feature/PROJ-1-a' }));
  await lanemate.onPullRequest(pullRequest(3, { files: ['other.js'], author: 'Linus' }));
  // #3 is merged, and the close event never arrived
  bitbucket.updatePullRequest(ref(3), { state: 'MERGED' });
  const readsBefore = bitbucket.callsOf('getDetails').length;

  const items = await page();
  assert.deepEqual(
    items.map(({ prId, author, ticket, files, overlaps }) => ({ prId, author, ticket, files, overlaps })),
    [
      { prId: 1, author: 'Ada', ticket: 'PROJ-1', files: ['README.md'], overlaps: [2] },
      { prId: 2, author: 'Grace', ticket: null, files: ['README.md'], overlaps: [1] },
    ]
  );
  // The record of #3 is gone, so it does not come back
  assert.deepEqual(await tracked(), [1, 2]);
  // One Bitbucket call per pull request
  assert.equal(bitbucket.callsOf('getDetails').length - readsBefore, 3);
});

test('the page keeps a pull request whose author and state cannot be read', async () => {
  const { bitbucket, lanemate, pullRequest, page } = setup();
  await lanemate.onPullRequest(pullRequest(1, { files: ['README.md'], author: 'Ada' }));
  bitbucket.failNext('getDetails');

  const items = await page();
  assert.deepEqual(items.map(({ prId, author, overlaps }) => ({ prId, author, overlaps })), [
    { prId: 1, author: 'Unknown', overlaps: [] },
  ]);
});

test('the page is empty without a repository', async () => {
  const { lanemate } = setup();
  assert.deepEqual(await lanemate.getActiveWork({ context: {} }), []);
});
