# Changelog

All notable changes to Lanemate are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html). See [docs/releasing.md](docs/releasing.md) for what alpha and beta mean in this project.

## [Unreleased]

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

[Unreleased]: https://github.com/lxcky77/Lanemate/compare/v0.1.0-beta.1...HEAD
[0.1.0-beta.1]: https://github.com/lxcky77/Lanemate/compare/v0.1.0-alpha.1...v0.1.0-beta.1
[0.1.0-alpha.1]: https://github.com/lxcky77/Lanemate/releases/tag/v0.1.0-alpha.1
