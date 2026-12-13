# Contributing to Lanemate

Thanks for your interest. Bug reports, ideas and pull requests are welcome.

## Report a bug or suggest a feature

Open an issue with the [bug report or feature request form](https://github.com/lxcky77/Lanemate/issues/new/choose). For a bug, say what you did, what you expected and what happened. For a security problem, follow [SECURITY.md](SECURITY.md) and do not open a public issue.

## Set up

You need Node 22 or 24. To run the tests, that is all:

```
npm install
npm test
```

To run the app itself you also need the Forge CLI (`npm install -g @forge/cli`), an Atlassian account and a Bitbucket Cloud workspace where you are an administrator:

```
forge login
forge register
forge deploy
forge install -p Bitbucket
```

`forge register` gives your copy its own app ID, so your deployments never touch the published app.

## Make a change

1. Pick an issue, or open one first so the change can be discussed.
2. Create a branch from `main` named after the kind of change: `feat/...`, `fix/...`, `docs/...` or `chore/...`.
3. Keep the overlap rules in `src/overlap.js` and add a test in `test/` for any rule you change.
4. Add a line under `[Unreleased]` in [CHANGELOG.md](CHANGELOG.md).
5. Open a pull request into `main` that names the issue (`Closes #12`). The CI check must pass.

Where things live is listed under "For developers" in the [README](README.md#for-developers). Versions and release stages are described in [docs/releasing.md](docs/releasing.md).

## License

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE).
