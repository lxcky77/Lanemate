# Lanemate

Lanemate warns developers when two pull requests (or two Jira tickets) overlap, so teams stop duplicating work. It is a Forge app for Jira and Bitbucket.

## Files

- `manifest.yml`: what the app is, which events it listens to, and which permissions it asks for.
- `src/index.js`: the backend. It reacts to Bitbucket pull request events, saves records, posts warning comments, and answers the Jira panel.
- `src/frontend/index.jsx`: the Jira issue panel, which lists open pull requests.
- `package.json`: project name only. Dependencies are added by the install step below.

## Setup (one time)

1. Install Node.js (current LTS version).
2. Install the Forge CLI:
   ```
   npm install -g @forge/cli
   ```
3. Log in with an Atlassian API token. Create one at https://id.atlassian.com/manage-profile/security/api-tokens, then run:
   ```
   forge login
   ```
4. Open a terminal in this folder and install the libraries:
   ```
   npm install @forge/api @forge/kvs @forge/resolver @forge/bridge @forge/react
   ```
5. Register the app. This writes a new app ID into `manifest.yml`:
   ```
   forge register
   ```
6. Deploy the code to the cloud:
   ```
   forge deploy
   ```
7. Install it on a Jira site. If you don't have a test site yet, `forge site provision` can create one. Then run:
   ```
   forge install
   ```
   Pick your Jira site, and pick your Bitbucket workspace too if the prompt offers it.

After any code change, run `forge deploy` again. The site picks up the new code without a new install.

## Testing

1. In your Bitbucket workspace, create a repository with a `README.md` file.
2. Create branch `feature/PROJ-1-login` (use a real Jira ticket key from your test site) and change `src/app.js`.
3. Open a pull request from it.
4. Create a second branch, `fix/PROJ-2-login-bug`, that also changes `src/app.js`, and open a second pull request.
5. Expect a Lanemate comment on both pull requests, a comment on each Jira ticket, and both pull requests listed in the Lanemate panel on a Jira issue.

## Troubleshooting

- If `forge deploy` reports a missing scope, add that scope under `permissions.scopes` in `manifest.yml`, then deploy again.
- If `forge deploy` complains about the Jira panel section of `manifest.yml`, copy the exact error message.
- Logs: run `forge --help` to find the logs command (it is usually `forge logs`).
