# Versions and releases

Lanemate uses [Semantic Versioning](https://semver.org): `MAJOR.MINOR.PATCH`, with a pre-release label while a version is not final. Every release is a git tag `v<version>`, a GitHub Release, and a section in `CHANGELOG.md`.

## Stages

Each stage maps to one Forge environment.

| Stage | Version looks like | Meaning | Forge environment |
| --- | --- | --- | --- |
| Alpha | `0.1.0-alpha.1` | Works, but features are still being added. For the developer only. | `development` |
| Beta | `0.1.0-beta.1` | Feature complete. Only fixes, docs and testing from here. | `staging`, and `production` when outside testers need the installation link |
| Release | `0.1.0` | Tested and final. | `production` |

The counter after the label goes up with each new build of the same stage: `0.1.0-beta.1`, `0.1.0-beta.2`, and so on.

After a release:

- a bug fix raises PATCH (`0.1.1`),
- a new feature raises MINOR (`0.2.0`) and starts again at alpha,
- `1.0.0` is the first version with a promise not to break existing installations.

Forge keeps its own major version per environment and raises it when the manifest's scopes or egress change. That number is separate from the app version here. A change of scopes means existing installations must approve an upgrade, so say so in the changelog.

## Day-to-day work

1. One ticket, one branch from `main`: `feat/t9b-pr-card`, `fix/...`, `docs/...`, `chore/...`.
2. Deploy and test in development: `npm run deploy:alpha`.
3. Add a line under `[Unreleased]` in `CHANGELOG.md`.
4. Open a pull request into `main` that names the ticket (`Closes #19`), and merge it once it works.

`main` must always be deployable.

## Making a release

1. On a branch, move the `[Unreleased]` entries in `CHANGELOG.md` under a new heading `[<version>] - <date>`, update the links at the bottom, and set the same version in `package.json` (`npm version <version> --no-git-tag-version`). Merge the pull request.
2. On the updated `main`, tag and push:

   ```
   git tag -a v<version> -m "Lanemate <version>"
   git push origin v<version>
   ```

3. Deploy to the environment of the stage. Run Forge from PowerShell on Windows.

   ```
   npm run deploy:beta       # staging
   npm run deploy:release    # production
   ```

4. Create the GitHub Release from the changelog section. Mark alpha and beta versions as pre-releases:

   ```
   gh release create v<version> --title "Lanemate <version>" --notes "<changelog section>" --prerelease
   ```

## Plan for Codegeist 2026

| Version | When | What |
| --- | --- | --- |
| `0.1.0-alpha.1` | 13 Dec | Core app working in development (T1 to T11). |
| `0.1.0-beta.1` | 13 Dec | README, demo script, release process (T12, T13). On staging and production. |
| `0.1.0-beta.N` | until 21 Dec | Fixes found during demo rehearsals and the test installation. |
| `0.1.0` | 22 Dec | The version that is submitted. |
