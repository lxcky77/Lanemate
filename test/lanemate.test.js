import test from 'node:test';
import assert from 'node:assert/strict';

import { createLanemate } from '../src/lanemate.js';
import { createMemoryBitbucket } from '../test-support/memory-bitbucket.js';
import { createMemoryStorage } from '../test-support/memory-storage.js';

// The pull request event handling, driven through the in-memory adapters

const WORKSPACE = '{workspace-1}';
const REPO = '{repo-1}';

const setup = () => {
  const bitbucket = createMemoryBitbucket();
  const storage = createMemoryStorage();
  const lanemate = createLanemate({ bitbucket, storage });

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

  return { bitbucket, storage, lanemate, pullRequest, ref, page };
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

test('a pair warned by an earlier version is not warned again', async () => {
  const { bitbucket, storage, lanemate, pullRequest } = setup();
  await storage.set('warned:pr:repo-1:1:pr:repo-1:2', true);
  await lanemate.onPullRequest(pullRequest(1, { files: ['README.md'], author: 'Ada' }));
  await lanemate.onPullRequest(pullRequest(2, { files: ['README.md'], author: 'Grace' }));
  assert.deepEqual(bitbucket.comments, []);
});

test('an event the app caused itself is ignored', async () => {
  const { bitbucket, storage, lanemate, pullRequest } = setup();
  await lanemate.onPullRequest({ ...pullRequest(1, { files: ['README.md'] }), selfGenerated: true });
  assert.deepEqual(storage.keys(), []);
  assert.deepEqual(bitbucket.calls, []);
});

// ---------- records ----------

test('an open pull request is stored without the author name', async () => {
  const { storage, lanemate, pullRequest } = setup();
  await lanemate.onPullRequest(
    pullRequest(1, { files: ['README.md'], author: 'Ada', title: 'PROJ-1 Add login', branch: 'feature/login' })
  );
  assert.deepEqual(await storage.get('pr:repo-1:1'), {
    key: 'pr:repo-1:1',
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
});

test('an update for a merged pull request leaves no record and no warning', async () => {
  const { bitbucket, storage, lanemate, pullRequest } = setup();
  await lanemate.onPullRequest(pullRequest(1, { files: ['README.md'], author: 'Ada' }));
  await lanemate.onPullRequest(pullRequest(2, { files: ['README.md'], author: 'Grace', state: 'MERGED' }));
  assert.deepEqual(storage.keys(), ['pr:repo-1:1']);
  assert.deepEqual(bitbucket.comments, []);
});

test('a merged or declined pull request loses its record', async () => {
  const { storage, lanemate, pullRequest } = setup();
  const event = pullRequest(1, { files: ['README.md'], author: 'Ada' });
  await lanemate.onPullRequest(event);
  assert.deepEqual(storage.keys(), ['pr:repo-1:1']);

  await lanemate.onPullRequestClosed(event);
  assert.deepEqual(storage.keys(), []);
});

test('files that could not be read are read again when another pull request arrives', async () => {
  const { bitbucket, storage, lanemate, pullRequest } = setup();
  bitbucket.failNext('getChangedFiles');
  await lanemate.onPullRequest(pullRequest(1, { files: ['README.md'], author: 'Ada' }));
  assert.deepEqual((await storage.get('pr:repo-1:1')).files, []);
  assert.equal((await storage.get('pr:repo-1:1')).filesUnknown, true);

  await lanemate.onPullRequest(pullRequest(2, { files: ['README.md'], author: 'Grace' }));
  const stored = await storage.get('pr:repo-1:1');
  assert.deepEqual(stored.files, ['README.md']);
  assert.equal('filesUnknown' in stored, false);
  assert.deepEqual(bitbucket.commentsOn(1), [WARNING_ON_1]);
  assert.deepEqual(bitbucket.commentsOn(2), [WARNING_ON_2]);
});

// ---------- the Lanemate page ----------

test('the page lists open pull requests with author and overlaps, and drops one that is no longer open', async () => {
  const { bitbucket, storage, lanemate, pullRequest, ref, page } = setup();
  await lanemate.onPullRequest(pullRequest(2, { files: ['README.md'], author: 'Grace' }));
  await lanemate.onPullRequest(pullRequest(1, { files: ['README.md'], author: 'Ada', branch: 'feature/PROJ-1-a' }));
  await lanemate.onPullRequest(pullRequest(3, { files: ['other.js'], author: 'Linus' }));
  // #3 is merged, and the close event never arrived
  bitbucket.updatePullRequest(ref(3), { state: 'MERGED' });
  const authorReadsBefore = bitbucket.callsOf('getAuthorName').length;

  const items = await page();
  assert.deepEqual(
    items.map(({ prId, author, ticket, files, overlaps }) => ({ prId, author, ticket, files, overlaps })),
    [
      { prId: 1, author: 'Ada', ticket: 'PROJ-1', files: ['README.md'], overlaps: [2] },
      { prId: 2, author: 'Grace', ticket: null, files: ['README.md'], overlaps: [1] },
    ]
  );
  // The record of #3 is gone, so it does not come back
  assert.equal(await storage.get('pr:repo-1:3'), undefined);
  assert.deepEqual(storage.keys().filter((key) => key.startsWith('pr:')), ['pr:repo-1:1', 'pr:repo-1:2']);
  // One Bitbucket call per pull request
  assert.equal(bitbucket.callsOf('getAuthorAndState').length, 3);
  assert.equal(bitbucket.callsOf('getAuthorName').length, authorReadsBefore);
  assert.equal(bitbucket.callsOf('getState').length, 3);
});

test('the page keeps a pull request whose author and state cannot be read', async () => {
  const { bitbucket, lanemate, pullRequest, page } = setup();
  await lanemate.onPullRequest(pullRequest(1, { files: ['README.md'], author: 'Ada' }));
  bitbucket.failNext('getAuthorAndState');

  const items = await page();
  assert.deepEqual(items.map(({ prId, author, overlaps }) => ({ prId, author, overlaps })), [
    { prId: 1, author: 'Unknown', overlaps: [] },
  ]);
});

test('the page is empty without a repository', async () => {
  const { lanemate } = setup();
  assert.deepEqual(await lanemate.getActiveWork({ context: {} }), []);
});
