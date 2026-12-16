# npm developer preview preparation

> **Historical preview documentation.** For stable apps, follow [Getting started](https://rivunex-akhininjas-projects.vercel.app/docs/getting-started/) and the [web 1.0.0 release notes](releases/web-1.0.md). The alpha workflow is outside this release.

This plan describes the 0.1.0-alpha.2 candidate. See the [alpha.2 migration guide](migration-alpha.2.md) for compatibility checks against alpha.1. All 25 workspace manifests remain private at their development versions. Native Swift/Kotlin SDKs are outside the npm release.

## Candidate inspection

After npm ci --ignore-scripts and npm run build:

```sh
npm run release:plan
npm run release:pack -- --pack /tmp/rivunex-candidate
```

The plan validates the workspace dependency closure, exact internal versions, topological order, built exports and bin targets. The pack step creates a new directory outside the checkout, stages private manifests with consistent proposed versions and internal dependency references, copies dist, README and MIT license, runs npm pack with lifecycle scripts disabled, verifies expected entries and writes SHA-256/integrity/size metadata. It does not mutate workspace versions, contact npm for publishing, or authorize public publishing. Tarballs deliberately remain private and are inspection artifacts, not final release artifacts. Checks are limited to filenames and manifest targets; review compiled contents for secrets, licensing and source provenance separately. The CLI starter templates now target the exact alpha candidate version. A separate release:consumer command installs all staged tarballs in a temporary project outside the monorepo and checks selected runtime APIs and core/store TypeScript declarations. CI runs this after packaging. The smoke test uses explicit local tarball dependencies and workspace development dependency ranges; it does not prove registry publishing, transitive dependency resolution without those explicit dependencies, all adapters or reproducible locked installs.

## Required sequence before public publishing

1. Confirm ownership and availability of every @rivunex scoped package using authenticated npm account access; absence from registry does not establish ownership.
2. The reviewed npm v3 lockfile is committed and locked CI installs passed; rerun security checks on the final candidate and resolve remaining readiness findings.
3. Verify package manifests, public API declarations, peer ranges, package dependencies, CLI templates and clean installs outside workspaces. Review all artifacts and native/AI limitations.
4. Approve an explicit package allowlist, version, prerelease dist-tag (alpha), trusted publisher configuration and protected GitHub environment. Only then publish the explicitly reviewed public-format staged candidates; source workspace manifests remain private. Publish dependencies before dependents; never use an unreviewed recursive workspace publish.
5. Use npm trusted publishing/provenance where supported, verify registry integrity and provenance against the approved commit and artifacts, and document release notes and known limitations. If partial publishing fails, stop and reconcile already published immutable versions before retrying. Do not overwrite versions or unpublish as routine rollback.

See release-security-checklist.md. No registry credentials or publish workflow are added by this phase. Name availability, ownership, provenance and repository protections remain unverified. Locked installation, private consumer smoke and native SDK simulation passed on the baseline, not necessarily on the final release candidate.

Run `npm run release:consumer -- /tmp/rivunex-candidate` after packing to exercise the isolated consumer smoke test. External peer and development dependencies may be fetched from npm. No publication occurs.

## Public-format candidate

Run `npm run release:pack -- --public-candidate /tmp/rivunex-alpha` to create public-format tarballs without publishing. Run `npm run release:consumer -- /tmp/rivunex-alpha` to validate them. CI uploads `rivunex-alpha-candidate` only after these checks pass. Review the actual artifact and registry permissions before any publish command. See [previous alpha.1 release notes](releases/0.1.0-alpha.1.md). No automatic publication or npm credentials are introduced.

The manually dispatched first-release workflow is documented in [npm publishing](npm-publishing.md). The packing command remains non-publishing; the separate workflow requires explicit approval, reviewed CI artifacts and npm authentication.

## Testing the generated apps

After a workspace build, run the following commands with a new output directory outside the repository.

```sh
npm run release:pack -- --public-candidate /tmp/rivunex-starter-check
node scripts/publish-alpha.mjs /tmp/rivunex-starter-check --verify
npm run release:consumer -- /tmp/rivunex-starter-check
```

Before installing the public candidate, CI runs the release verifier in offline verification mode. It checks the 25 expected packages, file sizes, SHA-256 and SHA-512 digests, packed manifest settings, dependency order and directory contents. This step uses no npm credentials and cannot authorize publication. The isolated consumer also exercises recovery from a broken loading view.

The public-format check runs the packed CLI in temporary directories. It replaces Rivunex version pins with verified local tarballs, adds the required transitive Rivunex packages and installs external dependencies with strict peer checks. Each project runs the CLI doctor and build commands.

- The basic counter runs in jsdom after a production build with the default Vite 8 range and again with Vite 7.3.8. The test clicks the button and checks the updated count.
- The static site must generate a homepage with the expected heading.
- SSR and fullstack starters run through the exported Fetch app, a host-managed Node HTTP handler and the standalone Node server. Each must serve the homepage, HEAD requests and the health endpoint. Only fullstack should return the sample product catalog.

The separate browser workflow exercises the framework in real browsers. The starter checks use local archives and cannot verify npm registry availability.
