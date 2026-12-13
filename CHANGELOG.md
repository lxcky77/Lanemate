# Changelog

All notable changes to Lanemate are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html). See [docs/releasing.md](docs/releasing.md) for what alpha and beta mean in this project.

## [Unreleased]

## [0.1.0-beta.5] - 2026-12-14

The Lanemate page is redesigned around the overlaps, and the backend loses its last repeated rules. Warnings behave as before.
### Added

- The Lanemate page shows the overlapping pairs first, one card per pair, with both pull requests, both authors and the reason: the shared Jira ticket key, or the first three shared files and how many more there are (T25).
- Pull request numbers on the page link to the pull request in Bitbucket (T25).
- A Reload button, a summary of open pull requests and overlaps, and clearer loading, error and empty states (T25).
- `GLOSSARY.md` with the project's terms: tracked pull request, ticket key, overlap, warning and Lanemate page (T25).

### Changed

- The open pull requests on the Lanemate page are a table with the author, branch, ticket, file count and status. The page now receives only what it shows, and no longer the stored records with every file path (T25).
- The rule that only open pull requests keep a record is written once in `src/lanemate.js`. It used to be repeated in the event handling, in the retry of unread files and in the page data. A record that cannot be deleted is now handled the same way everywhere: the failure is logged and the pull request counts as closed (T24).
- The tracking module owns the shape of a record. The event handling hands it the facts of the event, and the module sets the state, keeps the last known files and marks a record whose files could not be read. Records from earlier versions are returned in the current shape, so the overlap rules no longer handle them. Stored data keeps its format (T24).
- The Bitbucket module reads a pull request with one method, `getDetails`, in place of three. A state check now also fetches the author's display name; the name is still never stored (T24).
- The tests of the event handling check outcomes through the tracking module and the posted comments. The storage key layout is pinned in `test/tracking.test.js` only (T24).

### Fixed

- A pull request whose files could not be read shows "Not read yet" on the Lanemate page. It used to show "0 files changed" (T25).

## [0.1.0-beta.4] - 2026-12-14

The backend is restructured into tested modules, and the repository gets a license, a logo, contributor files and CI. Behaviour is unchanged apart from the Lanemate page dropping pull requests that are no longer open.

### Added

- Automated tests for the pull request event handling and the Lanemate page data, run against an in-memory adapter of Bitbucket (`test-support/`), and tests for the Bitbucket module itself (T21).
- Automated tests for pull request tracking, and for the cases that keep it correct: a late update after a close, a comment that could not be posted, pull requests that arrive at the same moment, and records left by earlier versions (T22).
- An MIT license (T23).
- A logo, banners and a social preview image in `docs/assets/`, and a new top section in the README with badges, an install button and a feature list (T23).
- `CONTRIBUTING.md`, `SECURITY.md`, issue forms for bug reports and feature requests, and a pull request template (T23).
- A CI workflow that runs the tests on every push to `main` and on every pull request (T23).

### Changed

- Every Bitbucket call about a pull request now goes through one module, `src/bitbucket.js`, which holds the paths, the paging, the status check and the error logging once. The event handling moved to `src/lanemate.js` and receives Bitbucket and storage as dependencies; `src/index.js` only wires the Forge ones. Warnings and the Lanemate page behave as before (T21).
- The Lanemate page reads the author and the state of each pull request in one Bitbucket call (T21).
- Pull request tracking is one module, `src/tracking.js`: it owns the stored records, the storage keys and the rule that each pull request of a pair is warned once. The event handling in `src/lanemate.js` uses it through a small interface and no longer builds storage keys. Nothing changes for users, and stored data keeps its format (T22).
- The build plan moved from `LANEMATE_PLAN.md` to `docs/plan.md`, and the test guide is now one section of the README (T23).

### Fixed

- A pull request that is no longer open but still has a record, because its state could not be read after an update, is left out of the Lanemate page, and the page deletes its record (T21).

## [0.1.0-beta.3] - 2026-12-13

Fixes from the code review of 13 December, and the first automated tests.

### Added

- The installation link in README Step 1 (T13).
- Automated tests for the overlap rules. Run them with `npm test` (T18).

### Changed

- The overlap rules now live in one module, `src/overlap.js`. The warning comments and the Lanemate page keep their wording (T18).
- Every Jira ticket key in the title and the branch name counts, not only the first. Two pull requests overlap by ticket when they share at least one key. The Lanemate page shows the first key (T18).
- A ticket key in a branch name counts in any letter case when it starts the branch name or follows a `/`: `feature/proj-1-login` carries PROJ-1 (T18).
- The demo reset script (`scripts/demo-reset.mjs`) refuses to reset any repository other than `lxcky/lanemate-demo` unless `--yes-decline-all` is passed, because it declines every open pull request there. `--status` needs no flag (T20).
- Section 4 of the plan describes the storage and the backend as they are now (T20).

### Fixed

- A pull request that was merged or declined no longer comes back on the Lanemate page or triggers a new warning when a late update arrives. Lanemate now checks the pull request's state in Bitbucket after saving and removes the record when it is no longer open (T16).
- A warning comment that Bitbucket rejects or that fails is retried on a later update of either pull request. Lanemate used to mark the pair as warned before posting, so one failed call meant the pair was never warned. Each pull request of a pair is now marked on its own, and the mark is removed when its comment could not be posted. Pairs warned by earlier versions are not warned again (T17).
- A pull request whose changed files could not be read no longer waits for its next commit to get overlap warnings. Its record is marked, and the files are read again when another pull request of the repository is opened or updated (at most five such records per event). A failed read still keeps the last known file list. When a pull request has more files than Lanemate reads (1,000 diffstat entries), this is now logged with the pull request id (T19).
- An open pull request's record saved before 0.1.0-beta.2 is now rewritten in storage without the author's name the next time the repository's pull requests are read. Until now the name was only left out in memory (T20).
- Technical terms such as UTF-8, SHA-256 and ISO-8601 are no longer read as ticket keys, and a key must stand alone: `XPROJ-1` carries no key (T18).

## [0.1.0-beta.2] - 2026-12-13

Lanemate no longer stores personal data.

### Changed

- The author's display name is no longer saved in app storage. Lanemate reads it from Bitbucket when it writes a warning or shows the Lanemate page.
- The record of a pull request is deleted when the pull request is merged or declined. It used to be kept and marked as closed.

### Removed

- Stored author names and records of closed pull requests from earlier versions. They are cleaned up the next time the repository's pull requests are read.

## [0.1.0-beta.1] - 2026-12-13

The first feature-complete build. Deployed to staging and production.

### Added

- README rewritten as a step-by-step test guide for someone new to the app (T13).
- Demo scenario script in `docs/demo-script.md` (T12).
- `scripts/demo-reset.mjs`, which puts the demo repository into a clean state (T12).
- This changelog and the release process in `docs/releasing.md`.
- `npm run deploy:alpha`, `deploy:beta` and `deploy:release` scripts.

## [0.1.0-alpha.1] - 2026-12-13

The first working build. Deployed to the development environment only.

### Added

- Bitbucket-only Forge app: manifest, registration and deployment (T2, ADR 0001).
- Changed files of a pull request read through the Bitbucket diffstat API (T5).
- Overlap detection between open pull requests of one repository, by shared files and by shared Jira ticket key (T6, T8).
- A warning comment on both pull requests, once per pair (T7).
- The Lanemate repository page, which lists open pull requests and their overlaps (T9).
- Merged and declined pull requests are removed from the page (T10).

### Fixed

- Storage keys no longer contain braces or `|` (T5, T6).
- Two events arriving at the same moment can no longer cause a double warning or lose a record, and a failed Bitbucket call no longer stops the rest (T11).

[Unreleased]: https://github.com/lxcky77/Lanemate/compare/v0.1.0-beta.5...HEAD
[0.1.0-beta.5]: https://github.com/lxcky77/Lanemate/compare/v0.1.0-beta.4...v0.1.0-beta.5
[0.1.0-beta.4]: https://github.com/lxcky77/Lanemate/compare/v0.1.0-beta.3...v0.1.0-beta.4
[0.1.0-beta.3]: https://github.com/lxcky77/Lanemate/compare/v0.1.0-beta.2...v0.1.0-beta.3
[0.1.0-beta.2]: https://github.com/lxcky77/Lanemate/compare/v0.1.0-beta.1...v0.1.0-beta.2
[0.1.0-beta.1]: https://github.com/lxcky77/Lanemate/compare/v0.1.0-alpha.1...v0.1.0-beta.1
[0.1.0-alpha.1]: https://github.com/lxcky77/Lanemate/releases/tag/v0.1.0-alpha.1
