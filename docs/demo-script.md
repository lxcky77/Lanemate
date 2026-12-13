# Lanemate demo script (about 3 minutes)

The script for the Codegeist demo video (T14). It has five beats: the problem, a pull request on a shared file, the warning on both pull requests, the Lanemate page, and a merge that clears the overlap.

## Before each run

1. Reset the demo repository. This declines every open pull request in `lxcky/lanemate-demo`, puts `src/checkout.js` back to its starting state, and prepares the two branches:

   ```powershell
   $env:BITBUCKET_EMAIL = "<your Atlassian email>"
   $env:BITBUCKET_API_TOKEN = "<Bitbucket-scoped API token>"
   node scripts/demo-reset.mjs
   ```

   Add `--open-first` if you want the first pull request opened for you, so the recording starts with one pull request already there.

2. Open three browser tabs in `bitbucket.org/lxcky/lanemate-demo`:
   - **Tab A:** Pull requests
   - **Tab B:** Create pull request (for the second branch)
   - **Tab C:** Apps → Lanemate
3. Check that the Lanemate page says "No open pull requests are tracked yet". If it lists anything, the reset didn't finish.
4. Hide bookmarks and notifications, and set the browser zoom to 125% so the text is readable in the video.

The two prepared branches:

| Branch | Pull request title | Files changed |
| --- | --- | --- |
| `feature/SHOP-12-discount-codes` | SHOP-12 Add discount codes to checkout | `src/checkout.js`, `src/discount.js` |
| `fix/SHOP-19-rounding-bug` | SHOP-19 Fix rounding of the checkout total | `src/checkout.js` |

They belong to different Jira tickets, so the overlap Lanemate finds is the shared file `src/checkout.js`.

## The script

| Time | On screen | Say |
| --- | --- | --- |
| 0:00–0:25 | Title card: "Lanemate. Stop building the same feature twice." Then the two branch names side by side. | "Two developers on one team. Anna adds discount codes to the checkout. Ben fixes a rounding bug in the same checkout file. Neither knows about the other. They find out at merge time, when one of them loses an afternoon to conflicts and rework. Lanemate tells them the moment it happens." |
| 0:25–0:55 | Tab A. Create a pull request from `feature/SHOP-12-discount-codes`. Show the pull request page: no comments. Switch to Tab C and select Reload: one pull request, "No overlaps" and the status "Clear". | "Lanemate is a Forge app for Bitbucket. Anna opens her pull request. Nothing else touches these files yet, so Lanemate stays quiet. On the Lanemate page in the repository, her pull request is listed with its Jira ticket, SHOP-12, and no overlap." |
| 0:55–1:35 | Tab B. Create the pull request from `fix/SHOP-19-rounding-bug`. Wait on the pull request page and reload after a few seconds. The Lanemate comment appears. Pause on it. | "Now Ben opens his pull request. It changes `checkout.js` too. Within seconds Lanemate comments on Ben's pull request: it overlaps with Anna's, both change `src/checkout.js`, check with her before merging." |
| 1:35–1:55 | Open the first pull request. Show the matching comment there. | "Anna gets the same heads-up on her pull request. Both developers know, and nobody had to go looking." |
| 1:55–2:25 | Tab C, select Reload. Point at the card under "Overlaps": both pull requests, both authors, and `src/checkout.js` as the reason. Then point at the table: the ticket keys and the status "Overlaps with". | "The Lanemate page shows every open pull request in the repository: the author, the branch, the Jira ticket key, how many files changed, and which pull requests overlap. Lanemate also treats two pull requests on the same Jira ticket as an overlap, even when the files differ." |
| 2:25–2:50 | Merge the first pull request. Tab C, select Reload: one pull request left, "No overlaps". | "Anna and Ben talk, and Anna merges first. Lanemate drops her pull request from the page and the overlap is gone. Each pair is warned once, so new commits never spam the thread." |
| 2:50–3:05 | Closing card: name, the tagline, "Built with Atlassian Forge for Bitbucket". | "Lanemate. Stop building the same feature twice." |

## Notes for recording

- The warning comment usually appears within 5 to 15 seconds. Cut the wait in the edit instead of talking over it.
- Both pull requests come from one Bitbucket account, so both comments name the same author. If you want two names on screen, open the second pull request from a second account that has write access to the repository.
- Lanemate posts one comment per pair of pull requests. If you update a pull request during the run, no second comment appears. This is expected.
- After the merge, the second pull request may show a conflict in `src/checkout.js`. That is the wasted afternoon the app warns about, and you can point at it.

## Rehearsal check (T12 is done when this passes twice in a row)

- [ ] Reset ran without errors, and the Lanemate page is empty.
- [ ] First pull request: no Lanemate comment, listed on the page with the status "Clear" and SHOP-12.
- [ ] Second pull request: one Lanemate comment on each pull request, naming `src/checkout.js`.
- [ ] Lanemate page: one card under "Overlaps" that names `src/checkout.js`, and two pull requests in the table, each with "Overlaps with" and the other's number.
- [ ] After the merge: one pull request left, "No overlaps" and the status "Clear".
- [ ] Run time under 3:30.
