# npm developer preview preparation

Proposed initial version: 0.1.0-alpha.1. This is a candidate designation, not a published release or authorization to publish. All 25 workspace manifests remain private at their existing development versions. Native Swift/Kotlin SDKs are not npm artifacts.

## Candidate inspection

After npm install --ignore-scripts and npm run build:

```sh
npm run release:plan
npm run release:pack -- --pack /tmp/rivunex-candidate
```

The plan validates the workspace dependency closure, exact internal versions, topological order, built exports and bin targets. The pack step creates a new directory outside the checkout, stages private manifests with consistent proposed versions and internal dependency references, copies dist, README and MIT license, runs npm pack with lifecycle scripts disabled, verifies expected entries and writes SHA-256/integrity/size metadata. It does not mutate workspace versions, contact npm for publishing, or authorize public publishing. Tarballs deliberately remain private and are inspection artifacts, not final release artifacts. Checks are limited to filenames and manifest targets; review compiled contents for secrets, licensing and source provenance separately. The CLI starter templates still reference development versions and must be updated before release. A separate release:consumer command installs all staged tarballs in a temporary project outside the monorepo and checks selected runtime APIs and core/store TypeScript declarations. CI runs this after packaging. The smoke test uses explicit local tarball dependencies and workspace development dependency ranges; it does not prove registry publishing, transitive dependency resolution without those explicit dependencies, all adapters or reproducible locked installs.

## Required sequence before public publishing

1. Confirm ownership and availability of every @rivunex scoped package using authenticated npm account access; absence from registry does not establish ownership.
2. Generate and commit a real reviewed lockfile; switch to locked installs, rerun security checks and resolve readiness findings.
3. Verify package manifests, public API declarations, peer ranges, package dependencies, CLI templates and clean installs outside workspaces. Review all artifacts and native/AI limitations.
4. Approve an explicit package allowlist, version, prerelease dist-tag (alpha), trusted publisher configuration and protected GitHub environment. Only then change private flags in a reviewed release PR. Publish dependencies before dependents; never use an unreviewed recursive workspace publish.
5. Use npm trusted publishing/provenance where supported, verify registry integrity and provenance against the approved commit and artifacts, and document release notes and known limitations. If partial publishing fails, stop and reconcile already published immutable versions before retrying. Do not overwrite versions or unpublish as routine rollback.

See release-security-checklist.md. No registry credentials or publish workflow are added by this phase. Name availability, ownership, dependency lockfile, provenance, clean installs, native SDK validation and repository protections remain unverified.

Run `npm run release:consumer -- /tmp/rivunex-candidate` after packing to exercise the isolated consumer smoke test. External peer and development dependencies may be fetched from npm. No publication occurs.
