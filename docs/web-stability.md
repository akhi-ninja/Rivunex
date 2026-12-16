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

The release owner can stage from GitHub and approve on npm as a solo maintainer. The workflow never approves submissions. It honors any protections configured on the `npm-release` environment and does not change repository settings. See [governance](../GOVERNANCE.md) for the separate code review policy.

#### Prepare the candidate

1. Enable 2FA on the npm maintainer account. Confirm permission to create and maintain all ten packages in the `@rivunex` scope. Check private names and pending submissions. A successful `npm whoami` cannot establish write access.
2. Set the GitHub Actions secret `NPM_STAGE_TOKEN` to a granular token with **Read and write (stage only)** for the `@rivunex` package scope. Leave 2FA bypass off. Keep the alpha workflow’s `NPM_TOKEN` separate. Organization management access alone does not grant package access. The workflow uses Node 24.24.0 with npm 11.21.3 and requests GitHub OIDC provenance.
3. Freeze main. Wait for CI, Security, Browser integration, Native SDK integration and Comparative benchmarks to succeed on the same main push. Copy the three values together from that push's CI summary. After merging a PR, use the new main build even if its packages have identical checksums.
4. Review `rivunex-web-core-candidate`, its plan digest, the browser evidence and the security checklist. Record explicit staging approval. **Staging a new name creates a public `0.0.0-stage` placeholder.** The proposed 1.0.0 contents wait for npm approval.

#### Stage and approve

Open [Stage or verify Rivunex web 1.0](https://github.com/akhi-ninja/Rivunex/actions/workflows/publish-web.yml) on `main`. Use **Run workflow** for each operation. Keep the same three candidate inputs through approval and verification.

| Input | Value |
| --- | --- |
| `candidate_run` | Successful main CI push run ID |
| `candidate_sha` | Full 40-character commit SHA |
| `plan_sha256` | Lowercase SHA-256 of the extracted `release-plan.json` |

1. As `@akhi-ninja`, select **stage web 1.0.0**. GitHub checks the current main commit, all five workflows, the CI artifact and all ten tarballs. It checks public and staged versions before submitting archives in dependency order. A green stage job means the packages are waiting for review.
2. Open **Staged Packages** on [npm](https://www.npmjs.com/). Confirm all ten package names, the publisher, version `1.0.0`, tag `latest` and each SHASUM against the staging job summary. Stop on unexpected or missing entries. Approve the reviewed versions with 2FA in dependency order. See [npm staged publishing](https://docs.npmjs.com/staged-publishing/).
3. Once all ten versions are visible, select **verify web 1.0.0** (the default). This separate read-only job needs no npm secret. It checks public integrity and tags, installs all ten versions from npm, compares lockfile hashes and runs `npm audit signatures`. It checks the certificate, workflow, reviewed commit and SHA-512 subject of every provenance statement before testing a clean consumer. Hold the announcement until this passes.

#### Recover an interrupted run

Do not use **Re-run jobs** for staging. Inspect the staging summary, the public registry and npm's pending submissions. Use `npm stage list`, `npm stage view <id>` and `npm stage download <id>` to reconcile the publisher, tag, version, source and checksums against the reviewed run. Resolve any ambiguous placeholder or mismatch first. A failure does not roll back earlier submissions or approvals.

If the same candidate is still on main, get renewed approval and start a fresh **resume staging web 1.0.0** dispatch. It skips exact public matches and pending entries with the expected tag, version, SHASUM and downloaded archive integrity. It stops on conflicts and ambiguous entries. If main changed, review a new build and reconcile prior submissions before staging anything else. For a verification failure, investigate the public packages and repeat **verify web 1.0.0** with the original inputs. Never resubmit an already published version.

To repeat only the public installation check, use the reviewed checkout, Node 24 with npm supporting `--include-attestations`, and the matching web artifact. Build the workspace first. Run the following after verifying the plan digest and latest tags.

```sh
CANDIDATE_SHA="$(git rev-parse HEAD)" node scripts/test-web-core.mjs /tmp/rivunex-web --from-registry
```

See the [candidate release notes](releases/web-1.0.md) for application migration, recovery and compatibility limits.
