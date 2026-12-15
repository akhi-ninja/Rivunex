# Proposed path to a stable Rivunex web core

Planning estimate as of December 15, 2026. These dates are targets for review. Each milestone depends on evidence from the previous one. No publication or change to the current alpha policy is authorized by this plan.

## Scope for review

Start with reactivity, component ownership, state, DOM rendering, SSR, hydration, routing and the build tools needed by a web app. Before beta, publish the exact package and entry-point list, supported runtimes, browser matrix and compatibility policy. Include every required transitive dependency in the review. Keep experimental integrations, native SDKs and AI capabilities separately labelled until each has its own production evidence.

The current packaging process stages all 25 packages together. A narrower stable scope requires a decision on versioning, dependency closure, templates, documentation and dist-tags. The existing alpha workflow only permits the next alpha. Never bypass its checks to promote a package.

## Suggested milestones

| Target | Decision and evidence |
| --- | --- |
| December 2026 | Review the alpha.2 artifacts from one main commit. Verify clean consumer installs, starter builds, migration from alpha.1, the package inventory and the [security checklist](release-security-checklist.md). Collect feedback from preview users. |
| January 2027 | Freeze the proposed web API for beta. Approve and test the prerelease policy, version transitions and rollback process. Have independent teams test the package builds in real applications, including an SSR site and a stateful app with forms and routing. |
| February 2027 | Cut a release candidate after triaging beta feedback. Retest the exact artifacts across supported environments. Record accessibility review, security findings, real-browser performance, retained-memory checks and a rollback rehearsal. |
| March 2027 | Consider a stable web release after at least four weeks on the candidate with no unresolved release blockers. Reassess the window after any breaking change or significant regression. |

## Release decision record

For each milestone record the commit, artifact digests, reviewer, CI links, tested applications, upgrade results, outstanding issues and rollback owner. Compare behavior and performance with the previous candidate under the same conditions. Include list refresh and reordering, focus preservation, server/client output agreement and teardown. Synthetic timings alone cannot establish production readiness.

Defer stable release for unresolved data loss, incorrect UI state, hydration failures on supported inputs, material performance regressions, incompatible public API changes or any blocking security finding. Follow the [publishing plan](npm-release-plan.md) for artifact and provenance checks. A stable version is a commitment to compatibility and maintenance within its declared scope.
