# Security Policy

The [web 1.0 release](docs/releases/web-1.0.md) covers ten stable npm packages. We welcome security reports about released packages and the development branch. Please identify the package and installed version or the source commit.

## Reporting vulnerabilities

Do not publish exploitable details in public issues or pull requests. Use the repository's Security tab and private vulnerability reporting if enabled: https://github.com/akhi-ninja/Rivunex/security

If private reporting is unavailable, request a confidential contact channel from the maintainer without including vulnerability details. Do not send credentials or personal data.

Include affected commit or version, impact, minimal reproduction, relevant environment and suggested mitigation if available. Test only systems you own or are authorized to test.

Maintainers will triage reports, coordinate remediation and agree on disclosure timing where practical. No guaranteed response SLA is established yet.

## Release security policy

Before stable releases, review dependency vulnerabilities and licenses, static-analysis findings, server/client boundaries and relevant threat models. Block releases for unresolved critical or high exploitable findings; documented exceptions require maintainer review, a rationale and a remediation plan. Record non-exploitable dependency findings with supporting evidence, and use VEX where appropriate. Never expose secrets in logs, client bundles or published artifacts.

Initial automated dependency audit, dependency review and CodeQL workflows are described in [Security automation](docs/security-automation.md). Repository settings must be configured to enforce merge gates. High and critical dependency findings fail the audit; code scanning findings require separate merge protection. No public release is authorized solely by a successful scan.

## Threat model and release evidence

Review the [threat model](docs/threat-model.md) for significant changes and every public release. Use the [release security gate](docs/release-security-checklist.md) to record evidence and blockers. High/critical actionable SAST and dependency findings block merge and release; lower severity findings require triage, owner and remediation tracking. Web 1.0.0 was approved and published. Each future release requires its own review and explicit approval. Reported security workflow success is not evidence of enforced branch review or complete absence of vulnerabilities.
