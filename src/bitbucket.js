// The Bitbucket module: every Bitbucket call Lanemate makes about a pull request. It owns the
// paths, the paging, the page limit, the status check, the logging and the error handling.
//
// Interface. Every method takes a pull request reference { workspaceId, repoId, prId } (a stored
// record has these fields, so a record can be passed), and no method throws:
//   getChangedFiles(ref)    array of paths, or null when Bitbucket can't be read
//   getAuthorName(ref)      the author's display name, or null
//   getState(ref)           OPEN, MERGED, DECLINED or SUPERSEDED, or null
//   getAuthorAndState(ref)  { author, state } from one call; both null when it can't be read
//   postComment(ref, text)  true when Bitbucket accepted the comment, false otherwise
//
// Two adapters satisfy this interface. This file is the implementation over Bitbucket's REST
// API; src/index.js gives it Forge's `route` and request function. The in-memory adapter in
// test-support/memory-bitbucket.js stands in for Bitbucket in tests.
//
// Nothing here imports @forge/api, so the module also runs under `npm test`.

const DIFFSTAT_PAGE_LENGTH = 100;
const MAX_DIFFSTAT_PAGES = 10;

// Bitbucket UUIDs must be wrapped in braces in API paths
const braces = (id) => (id.startsWith('{') ? id : `{${id}}`);

// `route` is the template tag of @forge/api, which is what makes a path safe: every path here
// is built with it. `request(path, options)` sends the request as the app and returns the
// response.
export const createBitbucket = ({ request, route }) => {
  // A route placed at the start of another route is taken over as it is, so this prefix is
  // written once
  const pullRequestPath = (ref) =>
    route`/2.0/repositories/${braces(ref.workspaceId)}/${braces(ref.repoId)}/pullrequests/${ref.prId}`;

  // The one place where a request is sent, its status checked and a failure logged. `task`
  // completes the log message "Lanemate: could not ...". Returns what `read` makes of the
  // response, or null when the request failed, Bitbucket refused it or the answer can't be read.
  const send = async (task, ref, buildPath, read, options) => {
    try {
      const res = await request(buildPath(), options);
      if (!res.ok) {
        console.error(`Lanemate: could not ${task}`, ref.prId, res.status);
        return null;
      }
      return await read(res);
    } catch (error) {
      console.error(`Lanemate: could not ${task}`, ref.prId, error);
      return null;
    }
  };

  const getChangedFiles = async (ref) => {
    const files = new Set();
    for (let page = 1; page <= MAX_DIFFSTAT_PAGES; page++) {
      const result = await send(
        'read changed files',
        ref,
        () => route`${pullRequestPath(ref)}/diffstat?pagelen=${DIFFSTAT_PAGE_LENGTH}&page=${page}`,
        async (res) => {
          const data = await res.json();
          for (const entry of data.values || []) {
            if (entry.new?.path) files.add(entry.new.path);
            if (entry.old?.path) files.add(entry.old.path);
          }
          return { more: Boolean(data.next) };
        }
      );
      if (!result) return null;
      if (!result.more) break;
      if (page === MAX_DIFFSTAT_PAGES) {
        // Bitbucket has more pages than Lanemate reads. The rest of the files is not compared.
        console.warn('Lanemate: changed files of pull request', ref.prId, 'cut off at', files.size, 'files');
      }
    }
    return [...files];
  };

  const getAuthorName = (ref) =>
    send(
      'read pull request author',
      ref,
      () => route`${pullRequestPath(ref)}?fields=author.display_name`,
      async (res) => (await res.json()).author?.display_name || null
    );

  const getState = (ref) =>
    send(
      'read pull request state',
      ref,
      () => route`${pullRequestPath(ref)}?fields=state`,
      async (res) => (await res.json()).state || null
    );

  const getAuthorAndState = async (ref) => {
    const result = await send(
      'read pull request author and state',
      ref,
      () => route`${pullRequestPath(ref)}?fields=author.display_name,state`,
      async (res) => {
        const data = await res.json();
        return { author: data.author?.display_name || null, state: data.state || null };
      }
    );
    return result ?? { author: null, state: null };
  };

  const postComment = async (ref, text) => {
    const posted = await send(
      'comment on pull request',
      ref,
      () => route`${pullRequestPath(ref)}/comments`,
      () => true,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: { raw: text } }),
      }
    );
    return posted === true;
  };

  return { getChangedFiles, getAuthorName, getState, getAuthorAndState, postComment };
};
