// The in-memory adapter of the Bitbucket module, for tests. It has the interface described in
// src/bitbucket.js and holds fake pull requests instead of calling Bitbucket.
//
// It lives outside test/ because `node --test` runs every file under test/ as a test file,
// and outside src/ so it is never part of the Forge function.

const METHODS = ['getChangedFiles', 'getAuthorName', 'getState', 'getAuthorAndState', 'postComment'];

const idOf = (ref) => `${ref.workspaceId}/${ref.repoId}/${ref.prId}`;

export const createMemoryBitbucket = () => {
  const pullRequests = new Map();
  const failures = new Map();
  // Every comment posted, in order: { prId, text }
  const comments = [];
  // Every call made, in order: { method, prId }
  const calls = [];

  // Records the call and finds the pull request. Returns null when the call was told to fail
  // or the pull request does not exist, as Bitbucket would refuse both.
  const enter = (method, ref) => {
    calls.push({ method, prId: ref.prId });
    const left = failures.get(method) || 0;
    if (left > 0) {
      failures.set(method, left - 1);
      return null;
    }
    return pullRequests.get(idOf(ref)) || null;
  };

  return {
    // ---------- the Bitbucket interface ----------

    getChangedFiles: async (ref) => {
      const pr = enter('getChangedFiles', ref);
      return pr ? [...pr.files] : null;
    },
    getAuthorName: async (ref) => {
      const pr = enter('getAuthorName', ref);
      return pr ? pr.author : null;
    },
    getState: async (ref) => {
      const pr = enter('getState', ref);
      return pr ? pr.state : null;
    },
    getAuthorAndState: async (ref) => {
      const pr = enter('getAuthorAndState', ref);
      return pr ? { author: pr.author, state: pr.state } : { author: null, state: null };
    },
    postComment: async (ref, text) => {
      const pr = enter('postComment', ref);
      if (!pr) return false;
      comments.push({ prId: ref.prId, text });
      return true;
    },

    // ---------- for the test to set up and look inside ----------

    // Adds a fake pull request, or replaces the one with the same reference
    addPullRequest: ({ workspaceId, repoId, prId, files = [], author = null, state = 'OPEN' }) => {
      pullRequests.set(idOf({ workspaceId, repoId, prId }), { files, author, state });
    },
    // Changes fields of a fake pull request: files, author or state
    updatePullRequest: (ref, changes) => {
      Object.assign(pullRequests.get(idOf(ref)), changes);
    },
    // Makes the next `times` calls of one method fail
    failNext: (method, times = 1) => {
      if (!METHODS.includes(method)) throw new Error(`Unknown Bitbucket method: ${method}`);
      failures.set(method, times);
    },
    comments,
    commentsOn: (prId) => comments.filter((comment) => comment.prId === prId).map((comment) => comment.text),
    calls,
    callsOf: (method) => calls.filter((call) => call.method === method),
  };
};
