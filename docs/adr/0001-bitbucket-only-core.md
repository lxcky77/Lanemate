# 0001: Bitbucket-only core, no Jira install

Date: 2026-12-13. Status: accepted.

## Context

The original plan had one Forge app that listens to Bitbucket pull request events, posts Jira comments with `requestJira`, and shows active work in a Jira issue panel backed by the same Forge storage.

Forge does not support that today:

- Multiple-app compatibility (one installation, shared storage) is GA only for Jira and Confluence ("App compatibility" docs, updated 30 Oct 2026).
- A Bitbucket-installed app calling `requestJira` gets "Request jira is not allowed from bitbucket context" (ECO-223).
- Bitbucket links exist only in the Global Apps EAP, which needs a sign-up with unknown approval time.

## Decision

Lanemate installs in a Bitbucket workspace only. It still detects overlaps by shared files and by a shared Jira ticket key parsed from the branch name or title, and it warns on both pull requests.

- The Jira issue panel is replaced by a `bitbucket:repoMainMenuPage` page that lists active work in the repository.
- A `bitbucket:repoPullRequestCard` shows the overlaps of the pull request being viewed (optional).
- The Jira comment moves to a stretch task (S3), done through a Jira API token and `fetch`, if time allows.

## Consequences

- Judges install one app in one place, with no tokens to set up.
- The "Integrate with an Atlassian product" requirement is met through Bitbucket.
- Jira appears only through ticket keys unless S3 lands.
