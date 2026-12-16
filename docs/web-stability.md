# Web core 1.0 release plan

Target public availability by **December 31, 2026**. Aim for a December 29 launch so there are two days to verify installation and address distribution issues. No intervening alpha publication is planned. A candidate is a test artifact and does not establish public availability.

## Scope

| Area | Packages under @rivunex |
| --- | --- |
| Reactive state and component ownership | reactivity, core, store |
| Rendering and hydration | renderer, runtime-dom, runtime-server, hydration |
| Navigation and build tools | router, compiler, vite |

These ten packages form a closed internal dependency set. Each internal dependency must pin 1.0.0. The [API inventory](../compatibility/web-1.0.json) covers 22 entry points. The check detects missing exports and changes of runtime kind. It cannot detect every TypeScript signature or behavior change.

The CLI, application server, SSG, SEO utilities, UI kit, native SDKs, offline support, accessibility tools, adapters and AI integrations are outside this release. The CLI starter source is a test fixture. Do not recommend the preview CLI to scaffold a 1.0 project.

## Candidate evaluation

Use Node 22.13 or later and a fresh directory outside the repository. Run from the candidate source commit.

```sh
npm ci --ignore-scripts
npm run build
node --test scripts/web-core.test.mjs scripts/web-registry.test.mjs scripts/publish-web.test.mjs scripts/web-provenance.test.mjs
npm run release:pack -- --web-candidate /tmp/rivunex-web
node scripts/test-web-core.mjs /tmp/rivunex-web
```

Alternatively download the **rivunex-web-core-candidate** artifact from a successful main CI run, verify the artifact digest and extract it into the same empty directory instead of packing. Run the consumer check against that directory. Never mix tarballs from different commits.

The test checks digests, manifests, package order and scope, then installs the ten archives into a new temporary consumer. It verifies entry points, typechecks a TSX app, builds a production Vite bundle, clicks the counter and tests routing, store updates, server markup reuse and teardown. External tools are installed from npm. The browser upgrade test also downloads two integrity-pinned preview packages.

### Browser verification before artifact upload

CI runs the same consumer with Playwright enabled before uploading the ten archives. To reproduce it locally on Linux, use the candidate directory from above and run these commands from the repository root.

```sh
export RIVUNEX_BROWSER_TOOLS="$(mktemp -d)"
cp tests/browser/tools/package.json tests/browser/tools/package-lock.json "$RIVUNEX_BROWSER_TOOLS/"
npm ci --prefix "$RIVUNEX_BROWSER_TOOLS" --ignore-scripts --no-audit --no-fund
node "$RIVUNEX_BROWSER_TOOLS/node_modules/playwright/cli.js" install --with-deps chromium firefox webkit
node scripts/test-web-core.mjs /tmp/rivunex-web
```

CI saves `web-evidence.json` in **rivunex-web-evidence** separately from the ten archives. Match the commit, run ID and plan SHA-256 with the candidate. Set `RIVUNEX_WEB_REPORT` to an output filename outside the candidate directory to save a local report. Outside GitHub Actions, the `commit` and `run` fields are normally null. Record `git rev-parse HEAD` separately from a clean checkout and match the plan digest against CI before comparing results.

The isolated consumer serves production builds on an ephemeral loopback port. Each browser exercises these journeys.

- **Summit** checks the real SSR response against its JSON endpoint before hydration, keyboard input, node reuse, saved sessions after reload, calendar content, invalid selections, focus recovery and denied storage.
- **Shopping cart** checks keyed input identity, focus and selection, totals, history navigation, form state and disposal.
- **Wholesale order** starts from a locked installation of `@rivunex/core` and `@rivunex/reactivity` at 0.1.0-alpha.1, upgrades both to the candidate, then restores the original manifest and lockfile with `npm ci`. The same form reads saved quantities across both changes. The other eight packages lack this historical baseline.

At 1280 and 320 CSS pixels, axe-core checks the two planner states, cart review and upgraded order form. Automated violations fail the run. Inspect any `manualReview` targets and verify keyboard order, screen reader announcements and zoom on real devices. The report records 30 synchronous Core/All filter cycles per engine after five warmups. Browser timers can round small samples to zero. Compare similar runners and investigate material regressions. The combined Summit and cart JavaScript budget is 18 KiB gzipped, counting shared chunks once. This leaves headroom above the initial 14,033-byte measurement. These tests exercise local builds and cannot substitute for independent production trials.

### Check npm for the ten web packages

Each command verifies the local release plan and archive digests before making anonymous requests to the public npm registry. No command publishes packages or changes tags.

```sh
node scripts/web-registry.mjs /tmp/rivunex-web --report
node scripts/web-registry.mjs /tmp/rivunex-web --preflight
```

CI uses the informational report so a registry outage does not discard a tested build. Preflight checks for visible conflicts before a first release. Only `version-absent` and `not-visible` pass. A 404 can also mean a private or inaccessible package. Verify organization permissions, ownership, name availability and publisher access separately before release.

Stop on `unknown`, `check-staging` or `review-latest` and inspect registry availability, pending releases and current tags. If any 1.0.0 already exists, stop the initial release. Investigate `conflict` against the reviewed digest and `check-latest` against the intended tag. Reconcile any partially published set before proceeding.

After publication, run `node scripts/web-registry.mjs /tmp/rivunex-web --require-published` on the same reviewed archives. All ten registry SHA-512 integrity values and latest tags must match. Check provenance separately and perform clean installation tests.

CI also opens all generated documentation pages in Chromium, follows the keyboard skip link and checks code reflow and accessibility at both widths. Review any contrast checks flagged for the home page gradient against its brightest background before sign-off.

## December milestones

| Date | Evidence to collect |
| --- | --- |
| 15–18 | Review the API scope, start the first web-only build and check npm ownership, publishing access and version availability for each package. |
| 19–23 | Run a stateful browser app and an SSR site against the candidate. Record accessibility, performance, navigation, form state, hydration, upgrade and rollback results. |
| 24–28 | Resolve blockers, freeze the exact main commit, rerun all checks, complete the [security review](release-security-checklist.md) and verify the web-only publication process. |
| 29–31 | After explicit release approval, publish only the reviewed web artifacts in dependency order. Verify all ten registry integrity values, provenance and latest tags, then install the public packages in clean applications before announcing availability. |

## Release decision

For each candidate record the source commit, CI and artifact links, digests, reviewer, pilot evidence, open risks and rollback owner. Defer publication for data loss, incorrect UI, broken compatibility, hydration failures, material performance regressions, security blockers or unverified release permissions. Recheck any replaced candidate.

The existing alpha workflow targets 25 packages and must not be used for web 1.0. The web build has no publishing credentials or publication step. The latest tag in its packed manifests describes the intended distribution only. The separate [stable web workflow](../.github/workflows/publish-web.yml) requires a manual dispatch. Merging a PR or building an artifact cannot start it.

### Stable web release procedure

1. Freeze main and check that CI, Security, Browser integration, Native SDK integration and Comparative benchmarks passed on the same main push. Record the CI run ID, commit SHA and artifact link. Download `rivunex-web-core-candidate` and compare the SHA-256 of its `release-plan.json` with the CI summary. Review the archives, run the browser and npm checks above, and record the release decision.
2. Before approval, check the active main ruleset requires at least one approving review. In the `npm-release` environment require a reviewer and select only the `main` branch for deployment. The stable workflow checks all three settings before submitting any package. Confirm the reviewer is independent and review bypass permissions. Verify `NPM_TOKEN` has publishing rights including new package creation in the scope. Check npm for private names and outstanding staged submissions. The workflow uses the token for npm authentication and GitHub OIDC for provenance. A successful identity check alone cannot establish write permissions.
3. After explicit release approval, select **Publish Rivunex web 1.0** on main. Supply the reviewed run ID, full commit SHA, lowercase release plan digest and `publish web 1.0.0`. The workflow checks main again, downloads the CI artifact and verifies every archive. It submits tarballs in dependency order and waits for matching public integrity and latest before proceeding.
4. On interruption, inspect npm before retrying. Published versions are immutable. Compare staged submissions with the intended publisher, version, tag and local tarball checksum before approval. Wait for registry visibility. If the approved archives still match and main has not moved, use a fresh dispatch with the original inputs and `resume web 1.0.0` after renewed approval. This skips only matching packages. Never resubmit a pending package. Conflicts, unexpected tags or changed main require a new review.
5. The separate read-only `verify-public` job retrieves the same plan, checks public tags, installs the ten exact registry versions, compares the lockfile integrity values and runs `npm audit signatures`. It verifies the signing certificate identifies GitHub Actions, the stable workflow on main and the reviewed source commit. It also checks the provenance statement against that workflow, commit and each tarball SHA-512 before running the isolated consumer. If it fails, hold the announcement. A failed verification does not undo publication.

To repeat only the public installation check, use the reviewed checkout, Node 24 with npm supporting `--include-attestations`, and the matching web artifact. Build the workspace first. Run the following after verifying the plan digest and latest tags.

```sh
CANDIDATE_SHA="$(git rev-parse HEAD)" node scripts/test-web-core.mjs /tmp/rivunex-web --from-registry
```

See the [candidate release notes](releases/web-1.0.md) for application migration, recovery and compatibility limits.
