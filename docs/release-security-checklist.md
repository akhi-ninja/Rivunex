# Release security gate

Each public npm release needs explicit approval. The [completed web 1.0.0 release](web-stability.md#publication-evidence) grants no approval for future versions. For each release candidate record the exact commit, reviewer, date and links to evidence. A checked item must have evidence; this checklist is not evidence of compliance.

For [web 1.0](web-stability.md#stable-web-release-procedure), record the staging run, the ten archive checksums and npm approval with 2FA. A separate GitHub deployment reviewer is optional for this release. Keep code review and any configured GitHub protections in effect. Staging a new name can create a public `0.0.0-stage` placeholder.

- [ ] Commit a reviewed npm lockfile from a real dependency resolution; switch CI and audit to npm ci and verify clean installs.
- [ ] Verify every GitHub Actions reference against the upstream repository and pin immutable commit SHAs; retain readable version comments.
- [ ] Require non-author human approval, up-to-date foundation checks, dependency audit, dependency review and applicable code scanning merge protection on main.
- [ ] Enable and verify dependency graph, private vulnerability reporting, secret scanning/push protection and alerts where available.
- [ ] Review npm audit, dependency licenses and CodeQL findings; resolve blocking findings under SECURITY.md.
- [ ] Generate an SBOM from the actual locked release dependencies; inventory optional native dependencies separately.
- [ ] Review threat model and attack surfaces changed since last release; attach regression and manual test evidence.
- [ ] Verify package names, ownership, versions, dependency closure, exports, license/readme, types and tarball contents with npm pack --dry-run; exclude credentials and private files.
- [ ] Test packed packages in clean consumer projects outside the monorepo.
- [ ] Review release workflow permissions and protected environment; configure npm trusted publishing and provenance for each approved package.
- [ ] Verify release artifact digests and provenance after publishing; document rollback/deprecation and vulnerability response.
- [ ] Review OpenSSF Scorecard and Best Practices evidence; do not claim a badge or certification before confirmation.
- [ ] Document known limitations and explicitly exclude unverified native/AI capabilities from production claims.

## Findings and exceptions

Maintain a review record containing finding identifier, source, affected component/version, severity, applicability, evidence, owner, remediation target and approval. High/critical exploitable dependency or SAST findings block merge/release. Unknown applicability is not evidence of non-exploitability. Incompatible licenses block release until resolved or reviewed with documented legal basis. Non-exploitable findings may be documented in VEX with justification and evidence, but existing automated audit gates do not consume VEX; never suppress a finding simply to pass CI. Lower severity findings require triage and tracked remediation. No blanket exceptions.

## Checks before each release

CI checks the workspace and browser tool lockfiles and requires full action commit IDs. Before release, verify repository protections, human approval enforcement, registry ownership, trusted publishing, final candidate review and public npm provenance. Do not publish on the basis of this checklist alone.
