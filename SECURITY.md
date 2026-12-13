# Security policy

## Supported versions

Only the latest version of Lanemate is supported. Fixes are released as a new version and are not backported.

## Report a vulnerability

Do not open a public issue for a security problem.

Report it privately through GitHub: open the [Security tab](https://github.com/lxcky77/Lanemate/security) of this repository and select **Report a vulnerability**. Include the steps to reproduce the problem and what an attacker could do with it.

You can expect a first answer within a week. If the report is confirmed, a fix is released and you are credited in the changelog, unless you prefer not to be named.

## What Lanemate has access to

Lanemate runs entirely on Atlassian Forge and has no external servers. It reads repositories and pull requests, writes pull request comments, and uses its own Forge storage. For each open pull request it stores the title, the branch name, the ticket keys and the changed file paths, and it deletes them when the pull request is merged or declined.
