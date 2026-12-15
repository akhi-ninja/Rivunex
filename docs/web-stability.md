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
node --test scripts/web-core.test.mjs
npm run release:pack -- --web-candidate /tmp/rivunex-web
node scripts/test-web-core.mjs /tmp/rivunex-web
```

Alternatively download the **rivunex-web-core-candidate** artifact from a successful main CI run, verify the artifact digest and extract it into the same empty directory instead of packing. Run the consumer check against that directory. Never mix tarballs from different commits.

The test checks digests, manifests, package order and scope, then installs the ten archives into a new temporary consumer. It verifies entry points, typechecks a TSX app, builds a production Vite bundle, clicks the counter and tests routing, store updates, server markup reuse and teardown. External dependencies are installed from npm. This is independent of registry availability for Rivunex itself.

## December milestones

| Date | Evidence to collect |
| --- | --- |
| 15–18 | Review the API scope, start the first web-only build and check npm ownership, publishing access and version availability for each package. |
| 19–23 | Run a stateful browser app and an SSR site against the candidate. Record accessibility, performance, navigation, form state, hydration, upgrade and rollback results. |
| 24–28 | Resolve blockers, freeze the exact main commit, rerun all checks, complete the [security review](release-security-checklist.md) and verify the web-only publication process. |
| 29–31 | After explicit release approval, publish only the reviewed web artifacts in dependency order. Verify all ten registry integrity values, provenance and latest tags, then install the public packages in clean applications before announcing availability. |

## Release decision

For each candidate record the source commit, CI and artifact links, digests, reviewer, pilot evidence, open risks and rollback owner. Defer publication for data loss, incorrect UI, broken compatibility, hydration failures, material performance regressions, security blockers or unverified release permissions. Recheck any replaced candidate.

The existing alpha workflow targets 25 packages and must not be used for web 1.0. The web build has no publishing credentials or publication step. The latest tag in its packed manifests describes the intended distribution only. A separate reviewed stable publishing path is needed before launch.
