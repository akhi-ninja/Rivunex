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

## Remaining work

The repository has no committed npm lockfile yet. Dependency audit and SBOM reflect the resolution performed by each run and are not reproducible release inventories. Commit a reviewed lockfile and switch CI to npm ci before a release. Actions are version-tagged rather than SHA-pinned; pin and review them before release. Coverage thresholds, real-browser tests, threat modeling, provenance, Scorecard and comprehensive license policy remain follow-up tasks.

## Dependency compatibility policy

Keep Node typings aligned with the Node 22 CI baseline, Angular within the supported adapter peer range, and TypeScript, jsdom and zone.js major/API transitions in dedicated compatibility PRs. Dependabot groups only minor/patch development updates and ignores selected incompatible major transitions (including zone.js minor transitions while pre-1.0). Review security advisories independently; these settings are not vulnerability suppressions. Do not use forced dependency resolution to bypass peer constraints.

## Readiness inventory

Run npm run security:readiness for a JSON inventory of obvious repository-local blockers (missing lockfile, tag-based Actions references, unlocked installs and accidentally public workspaces). Use -- --strict to fail on detected blockers. This is a conservative static inventory, not a YAML parser, dependency scan, lockfile consistency check or verification of GitHub settings. The current workflow runs it informationally; it does not bypass existing checks. See the threat model and release security gate for manual evidence. Scorecard integration, trusted publishing and immutable pins remain pending until upstream references and repository prerequisites are verified.

## Lockfile bootstrap

CI now emits a validated npm-lockfile-candidate artifact and uses npm ci if a committed lockfile is present. The security workflow also selects locked installation when available. See [bootstrap instructions](lockfile-bootstrap.md). The missing-lockfile fallback is temporary and must be removed once an actual reviewed lockfile is committed. This does not yet satisfy the release gate.
