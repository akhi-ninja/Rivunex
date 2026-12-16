# Contributing to Rivunex

Thank you for helping build an independent, lightweight universal application framework. Contributions from developers of all experience levels are welcome.

To build an application with published packages, follow [Getting started](https://rivunex-akhininjas-projects.vercel.app/docs/getting-started/). The steps below build the framework from source.

## Contributor setup

1. Search existing issues before opening a new issue. Report bugs with a minimal reproduction; discuss substantial features and breaking changes before implementation.
2. Fork the repository, clone your fork and create a focused branch from main.
3. Use Node.js 22.13 or newer and npm. Run `npm ci --ignore-scripts`, `npm run typecheck` and `npm test` from the repository root. For documentation changes, also run [the website checks](website/README.md).
4. Add or update automated tests for every major behavioral change, and regression tests for fixes. Update documentation and public API examples.
5. Open a pull request describing the problem, solution, test evidence, compatibility and performance implications. Keep unrelated changes separate.

## Engineering rules

- TypeScript strict mode; prefer explicit, typed public contracts and minimal dependencies.
- Keep reactivity, stores and component contracts independent of browser and native platform APIs.
- Avoid general-purpose virtual DOM reconciliation. Document localized reconciliation for keyed lists.
- Isolate SSR state per request and keep secrets and privileged AI operations out of client bundles.
- Preserve accessibility, semantic HTML and platform-specific behavior.
- Add reproducible measurements for performance claims; disclose benchmark environment.
- Do not commit credentials, personal data, generated build output or unlicensed third-party code.
- AI-assisted contributions are welcome, but contributors must review, test and take responsibility for submitted code and disclose material AI assistance in the PR.
- Propose significant public API or architectural changes through an issue or RFC before implementation.

## Review and tests

CI runs type checking, unit tests, builds, benchmark correctness checks and informational coverage on pushes and pull requests. Security workflows run dependency audit and CodeQL on main and PRs to main; dependency review requires repository configuration. The project policy is to require passing applicable checks and at least one non-author human approval before merging code into main. Maintainers should configure branch protection to enforce this policy; documentation alone does not enforce it.

Contributions must be your own work or appropriately licensed for inclusion. By submitting a contribution you agree to license it under the project's MIT terms. Retain applicable third-party notices. Follow the [code of conduct](CODE_OF_CONDUCT.md) and use the [security policy](SECURITY.md) for private vulnerability reports.

## Package integration tests

Tests of public APIs import the workspace package name rather than TypeScript source files. The root test command builds packages first, so Node exercises the actual compiled ESM entry points and relative JavaScript imports. Do not remove failing tests or bypass CI. Source-only tests may be added when needed for internal implementation details, using a compatible compilation strategy.
