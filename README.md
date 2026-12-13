<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.png">
  <img src="docs/assets/banner-light.png" alt="Lanemate: Stop building the same feature twice." width="640">
</picture>

[![CI](https://github.com/lxcky77/Lanemate/actions/workflows/ci.yml/badge.svg)](https://github.com/lxcky77/Lanemate/actions/workflows/ci.yml)
[![Version](https://img.shields.io/github/v/release/lxcky77/Lanemate?include_prereleases&label=version&color=0052CC)](https://github.com/lxcky77/Lanemate/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-0052CC)](LICENSE)
[![Built with Atlassian Forge](https://img.shields.io/badge/built%20with-Atlassian%20Forge-0052CC?logo=atlassian&logoColor=white)](https://developer.atlassian.com/platform/forge/)
[![Bitbucket Cloud](https://img.shields.io/badge/Bitbucket-Cloud-0052CC?logo=bitbucket&logoColor=white)](https://bitbucket.org/product)

Built for Codegeist 2026

[![Install on Bitbucket](https://img.shields.io/badge/Install%20on%20Bitbucket-0052CC?style=for-the-badge&logo=bitbucket&logoColor=white)][install]

[Test guide](#test-guide) · [How it works](#how-it-works) · [For developers](#for-developers) · [Changelog](CHANGELOG.md)

</div>

Lanemate is an Atlassian Forge app for Bitbucket Cloud. It warns developers when two open pull requests overlap, either because they change the same file or because they belong to the same Jira ticket. It posts a heads-up comment on both pull requests, and it lists every open pull request and its overlaps on a Lanemate page in the repository.

## Features

- **Same-file overlap.** Two open pull requests that change the same file both get a heads-up comment.
- **Same-ticket overlap.** Two pull requests that carry the same Jira ticket key, such as `SHOP-12`, in their branch name or title are warned too, even when they change different files.
- **One warning per pair.** New commits don't repeat the comment.
- **The Lanemate page.** A page in the repository shows the overlapping pairs with the reason for each, and lists every open pull request.
- **Nothing leaves Atlassian.** Lanemate runs entirely on Forge, has no external servers and stores no personal data.

## Test guide

You can follow this guide without having seen the app before, and it takes about 5 minutes.

### What you need

- A Bitbucket Cloud account.
- A Bitbucket workspace where you are an administrator. A free workspace is fine, and you can create one at https://bitbucket.org/workspace/create/.

You don't need a Jira site. Lanemate reads Jira ticket keys such as `SHOP-12` from branch names and pull request titles, and it doesn't call Jira.

### Step 1: Install Lanemate

1. Open the installation link:

   **[Install Lanemate on Bitbucket](https://developer.atlassian.com/console/install/f2f88e19-3e32-43ec-a66e-aeed9e16202f?signature=AYABeL2cxyrGR9M7miO9ov6bsO4AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBCktXCtNDTQCYljkChQH6tAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDHFmcAwpxw7g56uMngIBEIA7Jqds3iNvACdD8tgxgAqrkPGq2yxvK9HPuUaTo0ogUd4n7NNiyR6E9smA38Myf4RMOWs3B1ntNDL7wP0AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEXjLBJ5%2B35YTHRik%2Fqq3L7AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMRJ0F6s%2FcZr3pMAvtAgEQgDsYQOvsd8o4rjvDRO4D8BUrNixAL45U44ecog6BMybDICGZ5bodTaC%2FVaeaVWfNzwlOf0kcJQsI8N2SPQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAdJSqs%2FtTkiDwsqevoS5oLAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyH%2FIqzW8NnpxkZEOgCARCAO9jgZe62lH9T8Cd0MsPx4GQLHvug%2FDvuN6Qhe9PIj8c4ICdzOOv%2FpEkAASkpfE9Zd%2B2aLP71XuuzMxwUAgAAAAAMAAAQAAAAAAAAAAAAAAAAABa8lXATGE2DT0NumulIBvD%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADI1EhujWSTwH46L9Egrxy3ZV25yKN%2FykcF9mRjhUNXGF6IG92VNEl5e9vuy72FraIJOBaZd6s9itTMDR9yQAWCkYCE%3D&product=bitbucket)**

2. Sign in to Atlassian if asked.
3. Choose **Bitbucket**, then pick your workspace.
4. Review the permissions and confirm. Lanemate asks to read repositories and pull requests, to write pull request comments, and to use its own app storage.

### Step 2: Create a test repository

1. In your workspace, select **Create → Repository**.
2. Give it any name, for example `lanemate-test`.
3. Set **Include a README?** to **Yes**, so the repository has a main branch and a file to change.
4. Select **Create repository**.

### Step 3: Open the first pull request

1. In the repository, open **Source** and select `README.md`.
2. Select **Edit**, add a line of text, and select **Commit**.
3. In the commit dialog, tick **Create a pull request for this change**. If the dialog shows a branch name, change it to `feature/SHOP-12-readme` (optional, it shows the ticket key feature).
4. Commit, then select **Create pull request** on the next screen.

**What you should see:** nothing yet. There is only one pull request, so there is nothing to overlap with.

### Step 4: Open a second pull request that changes the same file

1. Go back to **Source**. Make sure the branch selector shows the main branch, and select `README.md` again.
2. Select **Edit**, add a different line, and select **Commit**.
3. Tick **Create a pull request for this change** again. Bitbucket creates a second branch.
4. Commit, then select **Create pull request**.

### Step 5: Check the result

**On both pull requests:** within about 15 seconds, a comment from Lanemate appears. Reload the page if you don't see it.

> Lanemate heads-up: this pull request overlaps with #1 by Your Name (both change README.md). Check with them before merging.

The first pull request gets the matching comment about the second one.

**On the Lanemate page:** in the repository's left sidebar, select **Apps → Lanemate**. At the top, under **Overlaps**, a card names both pull requests, their authors and the reason, here the file they both change. Below it, the **Open pull requests** table lists both with the author, the branch, the Jira ticket key if the branch or title has one, the number of changed files, and the status **Overlaps with** and the number of the other pull request. The pull request numbers are links.

### Step 6: Clear the overlap

1. Merge or decline one of the two pull requests.
2. Reload **Apps → Lanemate**.

**What you should see:** only the other pull request is left. The **Overlaps** section says **No overlaps**, and the pull request's status is **Clear**.

### More things to try

- **Same Jira ticket, different files.** Open two pull requests that change different files, and put the same key in both branch names or titles, for example `PROJ-7`. Lanemate warns both with "both work on PROJ-7".
- **No overlap.** Open a pull request that changes a different file and has a different ticket key or none. It gets no comment and its status is **Clear**.
- **New commits.** Push another commit to a pull request that was already warned. Lanemate doesn't repeat the comment, because each pair of pull requests is warned once.

### If something doesn't work

- **No comment appears.** Wait up to a minute and reload. Lanemate only sees pull requests that are opened or updated after it was installed, so push a new commit to a pull request that existed before the installation.
- **No "Lanemate" entry under Apps.** Reload the repository page. If it is still missing, check **Workspace settings → Installed apps** to confirm that the installation finished.
- **The Lanemate page is empty.** It lists open pull requests only, and only ones it has seen an event for (see the first point).

## How it works

- Bitbucket sends Lanemate an event when a pull request is opened, updated, merged, or declined (Forge `trigger` module).
- For each opened or updated pull request, Lanemate reads the changed files through the Bitbucket diffstat API and looks for a Jira ticket key in the title and branch name. It saves this in Forge storage (`@forge/kvs`).
- It compares the pull request with the other open pull requests of the same repository. Two pull requests overlap when they share a file or a ticket key. For each new overlapping pair it posts one comment on each pull request.
- The Lanemate page is a Forge UI Kit `bitbucket:repoMainMenuPage`. It asks a Forge resolver for the repository's open pull requests and works out the overlaps from current data.

Lanemate runs entirely on Atlassian Forge. It has no external servers and sends no data outside Atlassian.

Lanemate stores no personal data. For each open pull request it keeps the title, the branch name, the ticket key and the changed file paths in Forge storage, and it deletes them when the pull request is merged or declined. Author names are read from Bitbucket when they are shown and are not saved.

## For developers

| Path | What it is |
| --- | --- |
| `manifest.yml` | The Forge modules, events, and permission scopes. |
| `src/index.js` | The Forge entry point: wires Forge's Bitbucket requests and storage into the backend and exports the handlers. |
| `src/lanemate.js` | The backend: pull request event handling, warnings, and the data for the Lanemate page. |
| `src/tracking.js` | Pull request tracking: the stored records of open pull requests and the once-per-pull-request warnings. |
| `src/bitbucket.js` | Every Bitbucket call about a pull request: changed files, author, state, comments. |
| `src/overlap.js` | The overlap rules: ticket keys and whether two pull requests overlap. |
| `test/` | Automated tests. Run them with `npm test`. |
| `test-support/` | In-memory adapters of Bitbucket and storage, used by the tests only. |
| `src/frontend/index.jsx` | The Lanemate repository page (UI Kit). |
| `scripts/demo-reset.mjs` | Puts a demo repository into a clean state. |
| `docs/demo-script.md` | The script for the demo video. |
| `docs/releasing.md` | Versions, release stages, and how to release. |
| `docs/adr/` | Architecture decisions. |
| `docs/plan.md` | The original build plan. |
| `docs/assets/` | The logo, banners and social preview image. |

To run your own copy, you need Node 22 or 24 and the Forge CLI (`npm install -g @forge/cli`):

```
npm install
forge login
forge register
forge deploy
forge install -p Bitbucket
```

`forge register` gives your copy its own app ID.

Versions follow Semantic Versioning, and changes are listed in [CHANGELOG.md](CHANGELOG.md).

## Contributing

Bug reports, ideas and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md), and [SECURITY.md](SECURITY.md) for security problems.

## License

[MIT](LICENSE)

[install]: https://developer.atlassian.com/console/install/f2f88e19-3e32-43ec-a66e-aeed9e16202f?signature=AYABeL2cxyrGR9M7miO9ov6bsO4AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBCktXCtNDTQCYljkChQH6tAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDHFmcAwpxw7g56uMngIBEIA7Jqds3iNvACdD8tgxgAqrkPGq2yxvK9HPuUaTo0ogUd4n7NNiyR6E9smA38Myf4RMOWs3B1ntNDL7wP0AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEXjLBJ5%2B35YTHRik%2Fqq3L7AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMRJ0F6s%2FcZr3pMAvtAgEQgDsYQOvsd8o4rjvDRO4D8BUrNixAL45U44ecog6BMybDICGZ5bodTaC%2FVaeaVWfNzwlOf0kcJQsI8N2SPQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAdJSqs%2FtTkiDwsqevoS5oLAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyH%2FIqzW8NnpxkZEOgCARCAO9jgZe62lH9T8Cd0MsPx4GQLHvug%2FDvuN6Qhe9PIj8c4ICdzOOv%2FpEkAASkpfE9Zd%2B2aLP71XuuzMxwUAgAAAAAMAAAQAAAAAAAAAAAAAAAAABa8lXATGE2DT0NumulIBvD%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADI1EhujWSTwH46L9Egrxy3ZV25yKN%2FykcF9mRjhUNXGF6IG92VNEl5e9vuy72FraIJOBaZd6s9itTMDR9yQAWCkYCE%3D&product=bitbucket
