# Lanemate: build plan

Paste this whole file into Claude Code. Claude Code should split it into tickets, one per numbered task (T1 to T15), and work through them in order. The code starter is in this folder (`manifest.yml`, `src/index.js`, `src/frontend/index.jsx`, `README.md`). Read those files first.

> **Revised 13 Dec 2026:** Forge can't span Bitbucket and Jira in one app, so the core is Bitbucket-only. See `docs/adr/0001-bitbucket-only-core.md`. The tasks below have been updated, and the tickets live in GitHub Issues.

## 1. Goal

Lanemate is a Forge app for Atlassian Jira and Bitbucket. It warns developers when two open pull requests overlap, either because they change the same files or because they belong to the same Jira ticket. It posts a warning comment on both pull requests, and it shows open pull requests and their overlaps on a Lanemate page in the Bitbucket repository. Jira ticket keys (for example PROJ-123) in branch names and titles count as overlap. A Jira comment is a stretch task (S3).

The app is one entry in the Codegeist 2026 hackathon (Atlassian, run on Devpost). It is a solo project, and the team is not required.

## 2. Hard constraints

- Build with Atlassian Forge. Use the Forge CLI, not Connect.
- Integrate with at least one Atlassian product. This app uses Bitbucket, and it reads Jira ticket keys.
- It must be a working, non-trivial app. Judges install it from an installation link and test it. It must run the way the demo video shows.
- Category: Apps for Software Teams.
- Submission: an installation link with setup instructions, a public YouTube demo video under 5 minutes, a text description, an explanation of how the app meets the Forge requirement, the category, and English text.
- Deadline: Tuesday 22 December 2026, 12:00 Pacific, which is 21:00 Amsterdam time. Target: submit by 15:00 Amsterdam time on 22 December.
- The developer is solo and new to Forge. Keep the scope small and working.

## 3. Current state

- Devpost draft exists: project name "Lanemate", elevator pitch "Stop building the same feature twice.", and an "About the project" text describing the planned app. The "Built with" tags and the rest are still to be filled in.
- The code starter in this folder is written but has not been deployed or tested yet.
- Nothing is installed on a Jira site or Bitbucket workspace yet.

## 4. Architecture

Events and triggers:

- `avi:bitbucket:created:pullrequest` and `avi:bitbucket:updated:pullrequest` call `onPullRequest`.
- `avi:bitbucket:fulfilled:pullrequest` (merged) and `avi:bitbucket:rejected:pullrequest` (declined) call `onPullRequestClosed`.

Backend. `src/index.js` is the Forge entry point: it wires the real dependencies into `createLanemate` and exports the handlers the manifest names (`handler`, `onPullRequest`, `onPullRequestClosed`). The logic lives in `src/lanemate.js`, which receives its dependencies and imports nothing from Forge:

- `onPullRequest` reads the pull request's changed files through the Bitbucket diffstat API. It finds the Jira ticket keys (for example PROJ-123) in the title and branch name. It saves a record through the tracking module. After saving it checks the pull request's state in Bitbucket again, and deletes the record if the pull request is no longer open. That rule is written once, in `dropIfClosed`, and every path that saves a record or lists records goes through it. It compares the record with other open pull requests in the same repository. For each overlap it posts a Bitbucket comment on both pull requests, and it warns each pull request of a pair only once.
- `onPullRequestClosed` deletes the record when the pull request is merged or declined.
- A resolver function, `getTrackedPullRequests`, returns the data of the Lanemate page: the tracked pull requests (number, title, branch, author, first ticket key, file count, address) and the overlapping pairs with their reason. The page does not get stored records or full file lists. The resolver reads each pull request's author name, state and address from Bitbucket in one call and works out the overlaps when the page loads. A pull request that Bitbucket says is no longer open is left out, and its record is deleted. Overlaps are not stored.
- The overlap rules (finding ticket keys, comparing two records) live in `src/overlap.js`.

Bitbucket seam (`src/bitbucket.js`):

- One module owns every Bitbucket call about a pull request, with its path, paging, page limit, status check, logging and error handling. Its interface takes a pull request reference `{ workspaceId, repoId, prId }` (a stored record can be passed) and never throws: `getChangedFiles` (array, or null when unreadable), `getDetails` (`{ author, state, url }` from one call, all null when unreadable), `postComment` (true or false).
- Two adapters satisfy the interface. `createBitbucket({ request, route })` is the implementation over the REST API; `src/index.js` gives it Forge's `route` tag and `api.asApp().requestBitbucket`. `test-support/memory-bitbucket.js` is the in-memory adapter for tests: it holds fake pull requests, records posted comments, and can be told to fail a call.
- The test support files are outside `test/` because `node --test` runs every file under `test/` as a test file, and outside `src/` so they are never bundled into the Forge function.

Tracking module (`src/tracking.js`):

- One module owns the stored pull request records and the rule that each pull request of a pair is warned only once. The key format, the prefix query and its paging, the clean-up of records left by earlier versions and the atomic warning claim are its implementation; `src/lanemate.js` builds no storage keys and no records, and receives the module as `createLanemate({ bitbucket, tracking })`.
- Its interface takes a pull request reference `{ repoId, prId }` (a record can be passed): `track(facts)` (builds, saves and returns the record: it sets the state, keeps the last known files when the new ones are unreadable, and marks such a record), `forget(ref)`, `openIn(repoId)`, `fillInFiles(ref, files)` (saves freshly read files unless the record is gone or a newer update already has them) and `warnEachOnce(record, other, post)` (claims the warning for each pull request of the pair, calls `post`, and releases the claim when the post failed).
- Rules that are only about storage live in the module: the claim comes before the post and is released after a failed one, and the stored record is read again before fresh files are saved. Rules about the order of Bitbucket calls stay in `src/lanemate.js`: save first and then compare, and read the pull request's state after every save.
- `createTracking(storage)` sits on a low-level storage seam, an object with `get`, `set`, `delete` and `queryPrefix`. Two adapters satisfy it: `@forge/kvs` in `src/index.js`, and `test-support/memory-storage.js` in tests.

Storage layout (the implementation of the tracking module):

- Storage keys may not contain `{`, `}` or `|`, so strip the braces from UUIDs before building keys.
- Each pull request record is stored under the key `pr:<repoUuid>:<prId>` (the UUID without braces). A record holds: key, repoId, workspaceId, prId, title, branch, tickets (array of keys), ticket (the first key, or null), files (array of paths), state (OPEN), and `filesUnknown: true` only while the changed files could not be read. The author's name is not stored (it is read from Bitbucket when needed), and the record is deleted when the pull request closes.
- There is no shared list of open records. A prefix query on `pr:<repoUuid>:` finds a repository's records.
- `warned:<keyA>:<keyB>:<prId>` (keys sorted) holds `true` once that pull request of the pair has been warned. The older per-pair key `warned:<keyA>:<keyB>` is still honoured: such a pair counts as warned on both sides.

Frontend (`src/frontend/index.jsx`): a UI Kit `bitbucket:repoMainMenuPage` ("Lanemate" in the repository's left nav). It calls `getTrackedPullRequests` for the current repository. It shows a summary, one card per overlapping pair with the reason, and a table of the open pull requests with author, branch, ticket, file count and status. Optional: a `bitbucket:repoPullRequestCard` that shows the overlaps of the pull request being viewed.

Permissions: `storage:app`, `read:pullrequest:bitbucket`, `write:pullrequest:bitbucket`, `read:repository:bitbucket`. The Jira scopes are removed. The manifest also needs `app.runtime.name: nodejs24.x`.

Important API facts (verified in the Forge docs):

- The Bitbucket event payload has no workspace slug or full repository name. It has UUIDs only: `workspace.uuid` and `repository.uuid`. Bitbucket API paths use the UUID wrapped in braces, for example `/2.0/repositories/{workspace-uuid}/{repo-uuid}`. Check this in T4. If it fails, look up the slugs through the API and use those.
- The branch name in the payload is `pullrequest.source.branch`. The title is `pullrequest.title.value`. The author is `pullrequest.author.displayName`.
- Storage: use `kvs.get`, `kvs.set`, and `kvs.query().where('key', WhereConditions.beginsWith(...))`. Do not use `startsWith`, which is the legacy name.

## 5. Tasks (create one ticket each, in this order)

T1. Environment setup. Install Node LTS (the Forge CLI supports Node 22 or 24) and `@forge/cli`. Run `forge login` with an API token. Run `forge --version`.
- Done when: `forge --version` prints a version and `forge login` succeeds.

T2. Register and deploy the starter. Run `npm install @forge/api @forge/kvs @forge/resolver @forge/bridge @forge/react`, then `forge register` and `forge deploy`.
- Done when: `forge deploy` finishes with no errors. If it reports a bad field in the Bitbucket page section of the manifest (for example `title`), fix that field and deploy again.

T3. Install on a Bitbucket workspace. Create or use a Bitbucket Cloud workspace you administer. Run `forge install -p bitbucket` and enter the workspace URL.
- Done when: the Lanemate page appears in a repository's left nav, even if it says there is nothing to show.

T4. Bitbucket test data. Create a Bitbucket repository. Open a pull request from a branch with a Jira key in its name (for example `feature/PROJ-1-login`). Log the event with `console.log(JSON.stringify(event))` in `onPullRequest`, deploy, and check the log output.
- Done when: the logged event shows `pullrequest.id`, the title, the source branch, and the repository and workspace UUIDs. Remove or reduce the logging afterwards.

T5. Changed files. Test `getChangedFiles` against the pull request from T4. Confirm the file list matches what the Bitbucket UI shows. Test the braced UUID path. If the API returns 404 or a permission error, fix the path or the scope (see Risks).
- Done when: the record saved in storage contains the right file paths.

T6. Overlap detection. Open a second pull request on a different branch that changes one of the same files. Check that `overlapReason` finds it. Also check that a shared ticket key is treated as an overlap.
- Done when: the second pull request's record has the first one in its `overlaps` list, and a non-overlapping pull request has an empty list.

T7. Bitbucket warnings. Confirm that `postPrComment` writes a comment on both pull requests. Confirm that a second update to the same pull request does not add another warning for the same pair.
- Done when: each pair gets exactly one warning comment on each pull request.

T8. Jira ticket keys. Confirm that ticket keys are found in branch names and titles, that the ticket appears in the warning comment and on the Lanemate page, and that a branch without a key works. Remove `postJiraComment` from the core (it moves to S3).
- Done when: two pull requests on the same key are warned with "both work on KEY", and a pull request without a key shows no ticket.

T9. Lanemate repository page. Confirm that the page lists open pull requests of the current repository from `getTrackedPullRequests` (the repository UUID comes from the module context). Show the author, ticket, file count, and overlaps. Keep the empty-state message.
- Done when: the page shows the two pull requests from the demo, with the overlap listed on each.
- Optional, only if time allows: a `bitbucket:repoPullRequestCard` that shows only the overlaps of the pull request being viewed.

T10. Closing. Merge one pull request in the test repository. Confirm that `onPullRequestClosed` removes it from the Lanemate page. Then decline the other one and confirm the same thing.
- Done when: the Lanemate page is empty after both pull requests are closed.

T11. Hardening. Wrap every external call in try/catch. Make sure one failed API call does not stop the rest. Remove debug logging. Check the rate of calls on a repository with many pull requests (the code reads every open record on each update, which is fine for a demo).
- Done when: a bad response from either API is logged and the app keeps working.

T12. Demo scenario. Write a 3-minute script with these beats: the problem (two developers, one wasted afternoon), a pull request opened on a shared file, the warning comment appearing on both pull requests, the Lanemate page showing the overlap, and a merge that clears it.
- Done when: a full run of the script works from a clean state, twice in a row.

T13. Documentation for judges. Update `README.md` with a step-by-step test for someone who has never seen the app: how to install it on a Bitbucket workspace, how to set up a test repository, and what they should see. Make sure the installation link works from a fresh browser session.
- Done when: a person who has never used Lanemate can follow README.md and see the overlap warning.

T14. Demo video. Record the scenario from T12 with screen capture, under 5 minutes (aim for about 3). Use no copyrighted music and no third-party logos. Upload to YouTube and set it to public. Check that the link opens without signing in.
- Done when: the public YouTube link opens in a private browser window.

T15. Devpost submission. Fill in the rest of the Devpost project: "Built with" tags (Atlassian Forge, Bitbucket, JavaScript), the demo video URL, the installation link (follow Atlassian's "Start sharing your app" guide), the category (Apps for Software Teams), the explanation of how the app meets the Forge requirement, and the text. Update "About the project" so it describes what the app does, not what it plans to do. Save and continue, then submit before the deadline. Check that the project page shows as submitted.
- Done when: the project page shows as submitted and the installation link works.

## 6. Stretch tasks (only if the core demo works by Friday 18 December)

- S1. Rovo agent bonus ($1,500 category). Add a `rovo:agent` module so someone can ask an agent who is working on a file. The Forge docs describe the module.
- S2. Ticket status updates. When a pull request is opened, move its Jira ticket to In Progress. Only do this if the transition ID can be found reliably.
- S3. Jira comment. Post a comment on the Jira ticket through `fetch` to `api.atlassian.com` with a Jira API token stored as a Forge environment variable (`forge variables set --encrypt`). It must be optional, so the app works without the token.
- Do not start Teamwork Graph, GitHub support, full code review, or a Marketplace listing. They are out of scope.

## 7. Test scenarios (run before recording)

1. Two pull requests change the same file: both get a warning comment, and both appear on the Lanemate page with the overlap.
2. Two pull requests on the same Jira ticket: both get a warning, even with different files.
3. Two pull requests with different files and different tickets: no warnings.
4. A pull request updated with new commits: no second warning for the same pair.
5. A pull request merged or declined: removed from the Lanemate page.
6. A branch name without a Jira key: the app still works and shows no ticket.

## 8. Risks and fallbacks

- Bitbucket braced UUID paths may not work. Fallback: look up the workspace and repository slugs through the API, then use the slugs.
- Bitbucket scope names may differ from the ones in the manifest. Fallback: `forge deploy` reports the exact missing scope. Add it and deploy again.
- The Bitbucket page manifest fields may differ from the docs. Fallback: follow the deploy error, or create a fresh app with `forge create` using a Bitbucket template and move the code files into it.
- Jira and Bitbucket can't share one Forge app (decided in ADR 0001). Lanemate is Bitbucket-only, and Jira is reached through ticket keys and the optional S3.
- Time. If the core demo (T1 to T10) is not working by Friday 18 December, cut T9's optional part and T11 to a minimum, and record what works.

## 9. Schedule

- Mon 14 Dec: T1 to T3.
- Tue 15 to Wed 16 Dec: T4 to T6.
- Thu 17 to Fri 18 Dec: T7 to T10.
- Sat 19 Dec: T11 and T13. Feature freeze at the end of the day.
- Sun 20 Dec: T12 and T14 (script and record).
- Mon 21 Dec: T15 (fill in and check the Devpost draft), then a test install on a clean site.
- Tue 22 Dec: final check and submit by 15:00 Amsterdam time.

## 10. Working rules for Claude Code

- Check the Forge documentation before using any API. Do not guess method names or scope names.
- Run `forge deploy` after each change and read the output.
- Keep each change small and working before starting the next ticket.
- Do not add features outside this plan without asking.
