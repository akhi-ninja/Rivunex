# Rivunex web 1.0 candidate

Publication is pending. These notes describe the ten packages under review. The first stable release targets browser apps, server rendering and shared TypeScript logic.

| Use | Packages in the @rivunex scope |
| --- | --- |
| Signals, components and state | reactivity, core, store |
| Rendering and hydration | renderer, runtime-dom, runtime-server, hydration |
| Navigation | router |
| TSX and builds | compiler, vite |

The compatibility target covers [documented entry points](../../compatibility/web-1.0.json). Import from public exports. Internal files, hydration markers and generated code can change. Plan compatible fixes as patches, additive APIs as minor versions and breaking API changes as major versions. Native, AI, adapters, UI components, application server, static generation, CLI and offline packages remain outside this commitment.

## Try the candidate

Start with a clean checkout and the matching [web release plan](../web-stability.md). The isolated consumer installs local archives, typechecks TSX and builds an application. The browser runs use a temporary HTTP server and require the locked browser tools. No account or npm publishing token is needed to test the archives.

## Upgrade an application

1. Save the current application build, `package.json`, `package-lock.json` and editable data. Run the current tests and record a representative user journey before changing dependencies.
2. Use one reviewed version across all direct web dependencies. Check that the lockfile resolves a single copy of each Rivunex package. The preview CLI and adapters can bring in incompatible preview dependencies. Keep those applications on their existing build until the dependency tree is compatible.
3. Rebuild the server markup and client bundles together. Check hydration with an interaction before JavaScript loads, then verify forms, keyboard focus, navigation, storage failures and disposal. Vite projects should use Vite 7 or 8 and test their production build.
4. Test an upgrade and rollback on a copy of the saved data. Include changes made before and after the upgrade. The automated order example exercises the previously published core and reactivity packages. Applications own their persisted formats and migrations.
5. On a regression, pause writes or capture them in a replayable log. Snapshot the current data before attempting recovery. If the old application cannot read the migrated format, reverse the migration on a copy using the tested recovery procedure. Alternatively, restore the pre-upgrade backup to a separate location and reconcile later edits and deletions using the snapshot and change log. Resolve conflicts and verify the recovered records before switching over. If you cannot account for recent changes, keep the current data intact and escalate to the rollback owner.
6. Restore the earlier application bundle, `package.json` and `package-lock.json` together. Reinstall with `npm ci`, confirm the previous version can read and update the recovered data, then repeat the user journey before resuming writes. Keep versioned assets available for browsers with older HTML.

For a partial npm release, pause publication and reconcile the registry before resuming. For a confirmed bad version, notify maintainers, review deprecation and publish a corrected patch after approval. Report security issues through the [security policy](../../SECURITY.md).

## Limits of the release evidence

The tests use production builds with local HTTP traffic. Measurements depend on the runner and browser. An application owner should still review the deployment, assistive technology behavior, real devices and user-specific data flows. An automated accessibility scan cannot certify conformance.
