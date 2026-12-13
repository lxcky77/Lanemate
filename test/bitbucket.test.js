import test from 'node:test';
import assert from 'node:assert/strict';

import { createBitbucket } from '../src/bitbucket.js';

// The Bitbucket module over a fake request function: paths, paging, the page limit, and what
// each method returns when Bitbucket refuses or fails

// Stands in for the `route` tag of @forge/api: a route is an object, not a string, and a
// route placed inside another one is taken over as it is
const route = (strings, ...values) => ({
  route: strings.reduce((path, part, index) => {
    if (index >= values.length) return path + part;
    const value = values[index];
    return path + part + (value?.route ?? String(value));
  }, ''),
});

const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const refused = (status) => ({ ok: false, status, json: async () => ({}) });

// `answers` are given out in order: a response, or a function that returns or throws one
const setup = (t, answers) => {
  const requests = [];
  const request = async (path, options) => {
    requests.push({ path: path.route, options });
    const answer = answers.shift();
    return typeof answer === 'function' ? answer() : answer;
  };
  const errors = t.mock.method(console, 'error', () => {});
  const warnings = t.mock.method(console, 'warn', () => {});
  return { bitbucket: createBitbucket({ request, route }), requests, errors, warnings };
};

const REF = { workspaceId: '{workspace-1}', repoId: 'repo-1', prId: 7 };
const PR_PATH = '/2.0/repositories/{workspace-1}/{repo-1}/pullrequests/7';

test('changed files are read page by page, each path once', async (t) => {
  const { bitbucket, requests, errors } = setup(t, [
    ok({ values: [{ new: { path: 'a.js' }, old: { path: 'a.js' } }, { new: { path: 'b.js' }, old: { path: 'old-b.js' } }], next: 'more' }),
    ok({ values: [{ old: { path: 'gone.js' } }, { new: { path: 'a.js' } }] }),
  ]);
  assert.deepEqual(await bitbucket.getChangedFiles(REF), ['a.js', 'b.js', 'old-b.js', 'gone.js']);
  assert.deepEqual(requests, [
    { path: `${PR_PATH}/diffstat?pagelen=100&page=1`, options: undefined },
    { path: `${PR_PATH}/diffstat?pagelen=100&page=2`, options: undefined },
  ]);
  assert.equal(errors.mock.callCount(), 0);
});

test('changed files stop at ten pages and the cut-off is logged', async (t) => {
  const pages = Array.from({ length: 12 }, (_, index) => ok({ values: [{ new: { path: `file-${index}.js` } }], next: 'more' }));
  const { bitbucket, requests, warnings } = setup(t, pages);
  const files = await bitbucket.getChangedFiles(REF);
  assert.equal(files.length, 10);
  assert.equal(requests.length, 10);
  assert.deepEqual(warnings.mock.calls.map((call) => call.arguments), [
    ['Lanemate: changed files of pull request', 7, 'cut off at', 10, 'files'],
  ]);
});

test('changed files are null when a page is refused or fails', async (t) => {
  const { bitbucket, errors } = setup(t, [
    ok({ values: [{ new: { path: 'a.js' } }], next: 'more' }),
    refused(500),
    () => {
      throw new Error('network');
    },
  ]);
  assert.equal(await bitbucket.getChangedFiles(REF), null);
  assert.equal(await bitbucket.getChangedFiles(REF), null);
  assert.deepEqual(errors.mock.calls[0].arguments, ['Lanemate: could not read changed files', 7, 500]);
  assert.equal(errors.mock.calls[1].arguments[0], 'Lanemate: could not read changed files');
  assert.equal(errors.mock.callCount(), 2);
});

test('author and state are read from the pull request', async (t) => {
  const { bitbucket, requests } = setup(t, [
    ok({ author: { display_name: 'Ada' } }),
    ok({ state: 'MERGED' }),
    ok({ author: { display_name: 'Ada' }, state: 'OPEN' }),
  ]);
  assert.equal(await bitbucket.getAuthorName(REF), 'Ada');
  assert.equal(await bitbucket.getState(REF), 'MERGED');
  assert.deepEqual(await bitbucket.getAuthorAndState(REF), { author: 'Ada', state: 'OPEN' });
  assert.deepEqual(requests.map((request) => request.path), [
    `${PR_PATH}?fields=author.display_name`,
    `${PR_PATH}?fields=state`,
    `${PR_PATH}?fields=author.display_name,state`,
  ]);
});

test('author and state are null when they cannot be read', async (t) => {
  const { bitbucket, errors } = setup(t, [refused(404), refused(403), refused(500), ok({}), ok({})]);
  assert.equal(await bitbucket.getAuthorName(REF), null);
  assert.equal(await bitbucket.getState(REF), null);
  assert.deepEqual(await bitbucket.getAuthorAndState(REF), { author: null, state: null });
  assert.deepEqual(errors.mock.calls.map((call) => call.arguments), [
    ['Lanemate: could not read pull request author', 7, 404],
    ['Lanemate: could not read pull request state', 7, 403],
    ['Lanemate: could not read pull request author and state', 7, 500],
  ]);
  // An answer without the fields is not a failure
  assert.equal(await bitbucket.getAuthorName(REF), null);
  assert.deepEqual(await bitbucket.getAuthorAndState(REF), { author: null, state: null });
  assert.equal(errors.mock.callCount(), 3);
});

test('a comment is posted, and the caller learns whether Bitbucket accepted it', async (t) => {
  const { bitbucket, requests, errors } = setup(t, [
    ok({ id: 1 }),
    refused(400),
    () => {
      throw new Error('network');
    },
  ]);
  assert.equal(await bitbucket.postComment(REF, 'Hello'), true);
  assert.deepEqual(requests, [
    {
      path: `${PR_PATH}/comments`,
      options: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"content":{"raw":"Hello"}}',
      },
    },
  ]);
  assert.equal(await bitbucket.postComment(REF, 'Hello'), false);
  assert.equal(await bitbucket.postComment(REF, 'Hello'), false);
  assert.deepEqual(errors.mock.calls[0].arguments, ['Lanemate: could not comment on pull request', 7, 400]);
  assert.equal(errors.mock.callCount(), 2);
});

test('a reference that cannot be turned into a path fails like any other call', async (t) => {
  const { bitbucket, requests, errors } = setup(t, []);
  assert.equal(await bitbucket.getState({ prId: 7 }), null);
  assert.equal(requests.length, 0);
  assert.equal(errors.mock.callCount(), 1);
});
