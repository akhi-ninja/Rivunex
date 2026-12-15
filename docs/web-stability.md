# Proposed path to a stable Rivunex web core

Planning estimate as of December 15, 2026. These dates are targets for review. Each milestone depends on evidence from the previous one. No publication or change to the current alpha policy is authorized by this plan.

## Scope for review

Start with reactivity, component ownership, state, DOM rendering, SSR, hydration, routing and the build tools needed by a web app. Before beta, publish the exact package and entry-point list, supported runtimes, browser matrix and compatibility policy. Include every required transitive dependency in the review. Keep experimental integrations, native SDKs and AI capabilities separately labelled until each has its own production evidence.

The current packaging process stages all 25 packages together. A narrower stable scope requires a decision on versioning, dependency closure, templates, documentation and dist-tags. The existing alpha workflow only permits the next alpha. Never bypass its checks to promote a package.

## Early access in December

Do not wait for a stable milestone to test the first distribution. Use the latest reviewed alpha candidate from a successful main CI run. For a local evaluation, extract the artifact outside the checkout and run the following from the corresponding source commit after installing locked dependencies and building the workspace.

```sh
node scripts/publish-alpha.mjs /path/to/candidate --verify
npm run release:consumer -- /path/to/candidate
```

The clean consumer installs the archives and builds the basic app on two Vite versions plus the static, SSR and fullstack starters. This validates the packaged code independently of registry availability. Follow the [release instructions](npm-publishing.md) before public distribution.

## Accelerated web release proposal

| Target | Decision and evidence |
| --- | --- |
| December 2026 | Ship the developer preview after candidate checks and approval. Verify all 25 public installs and start pilot testing immediately. |
| Late December | Freeze the web API, review version policy and test a web beta in an SSR site and a stateful app with forms and routing. Keep unrelated feature work out of the release. |
| Early January 2027 | If pilots pass, prepare a web release candidate. Record accessibility and security review, real-browser performance, upgrade results and a rollback rehearsal. |
| January 2027 | Review stable readiness as soon as independent pilot results, compatibility checks and the evidence below are complete. Defer for unresolved blockers. |

## Release decision record

For each milestone record the commit, artifact digests, reviewer, CI links, tested applications, upgrade results, outstanding issues and rollback owner. Compare behavior and performance with the previous candidate under the same conditions. Include list refresh and reordering, focus preservation, server/client output agreement and teardown. Synthetic timings alone cannot establish production readiness.

Defer stable release for unresolved data loss, incorrect UI state, hydration failures on supported inputs, material performance regressions, incompatible public API changes or any blocking security finding. Follow the [publishing plan](npm-release-plan.md) for artifact and provenance checks. A stable version is a commitment to compatibility and maintenance within its declared scope.
