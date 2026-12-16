# Security automation

## Checks

- CI / foundation: install with lifecycle scripts disabled, compile, strict type checking, all public API tests, build, and Node test coverage report. Coverage is informational initially; no minimum threshold is claimed.
- Security / Dependency audit: resolves npm dependency metadata without lifecycle scripts, runs npm audit with a high-severity failure threshold (including development dependencies), and publishes a CycloneDX inventory if the preceding checks succeed.
- Security / CodeQL JavaScript and TypeScript: extended static analysis on PRs, main and weekly scheduled runs. Results appear in GitHub code scanning when available.
- Dependency Review: blocks newly introduced dependency vulnerabilities of high/critical severity and explicitly listed GPLv3/AGPLv3 license identifiers. This is an initial deny list, not an exhaustive license compatibility determination.
- Dependabot: weekly npm and GitHub Actions dependency updates.

## Repository setup

After each workflow has run successfully, maintainers should require CI / foundation, Dependency audit and dependency-review through the main ruleset. Configure GitHub code scanning merge protection for CodeQL high/critical findings separately; successful analysis does not mean no findings. Enable dependency graph, Dependabot alerts, private vulnerability reporting and secret scanning/push protection in repository settings where available. Do not enable a required check that is not reported on all relevant PRs.

Code scanning, dependency review and alert features depend on repository visibility, settings and GitHub entitlements. Confirm availability and execution before claiming enforcement.

## Remediation

Review findings before merge and release. High/critical actionable findings block changes until fixed; no automated blanket exclusions. Lower severity findings are triaged and tracked with rationale and ownership. License exceptions and non-exploitability determinations require documented evidence and maintainer review; this workflow does not implement a VEX exception mechanism. Security fixes must include regression tests when practical. Never put sensitive exploit details in public tickets.

## Pinned actions and browser tools

Workflow actions use full commit IDs. The initial pins match the commits downloaded by the successful RV13 runs. The version comments identify the upstream release lines. Review each Dependabot update against the upstream repository, including the commit behind annotated tags. Retain the readable version comment and review changes to inputs and permissions.

The browser integration, web candidate and comparative jobs share the private manifest and lockfile under `tests/browser/tools`. Playwright and axe-core have exact versions. The order form uses a separate historical lock under `tests/web-core/upgrade` that is restored during the rollback test. The dependency audit checks that lockfile separately from the root workspace. To upgrade Playwright, update the exact version and regenerate its lockfile together. Review the resolved packages and run both browser workflows. The browser binaries and OS packages are installed separately.

## Dependency compatibility policy

Keep Node typings aligned with the Node 22 CI baseline, Angular within the supported adapter peer range, and TypeScript, jsdom and zone.js major/API transitions in dedicated compatibility PRs. Dependabot groups only minor/patch development updates and ignores selected incompatible major transitions (including zone.js minor transitions while pre-1.0). Review security advisories independently; these settings are not vulnerability suppressions. Do not use forced dependency resolution to bypass peer constraints.

## Readiness inventory

CI runs `npm run security:readiness -- --strict` and fails on detected findings. Reproduce the negative tests with `node --test scripts/readiness.test.mjs`. The scanner checks action references and install commands line by line, validates the isolated browser lockfile and checks workspace privacy. Run `node scripts/verify-lockfile.mjs` to check both dependency trees.

The scanner covers the workflow patterns used in this repository. It cannot interpret arbitrary YAML or shell scripts. Review branch protections, trusted publishing, provenance, licenses and release evidence separately.

## Lockfile bootstrap

The original bootstrap generated a validated candidate artifact. Phase 43B commits the exact candidate and removes the fallback; CI emits an npm-lockfile-verified artifact. See [bootstrap and provenance instructions](lockfile-bootstrap.md). Locked CI results and human review remain required.
