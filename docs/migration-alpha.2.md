# Moving from 0.1.0-alpha.1 to the alpha.2 candidate

> **Historical preview documentation.** For stable apps, follow [Getting started](https://rivunex-akhininjas-projects.vercel.app/docs/getting-started/) and the [web 1.0.0 release notes](releases/web-1.0.md). The alpha workflow is outside this release.

This guide covers staged tarballs. Publication requires a separate release decision.

## Application checklist

1. Keep all direct `@rivunex/*` dependencies on the same exact version. Rebuild the client and server together, including any generated templates. Preserve the previous lockfile and deployable bundles for rollback.
2. Continue importing from package roots and documented subpaths. Internal `dist` paths are outside the compatibility checks.
3. Exercise server rendering, hydration, navigation and teardown in your app. Check that mount hooks run once after successful attachment and cleanup runs on disposal.
4. If you need to roll back, restore the previous lockfile and deploy the matching client and server builds together.

## Custom renderers and routers

Existing custom instances can still provide just `owner`, `output` and `dispose`. When writing a renderer, call `instance.commitMount?.()` after a successful attachment. A failed or abandoned mount should dispose the instance without committing it. The return type of `instantiate` is now `MountableComponentInstance`, which always has `commitMount`.

Existing custom routers may omit `resolve` and `prefetch`. In that case view preloading uses `match` directly, so it cannot follow additional redirects on the adapter's behalf. Links skip speculative data loading. Normal navigation remains available.

```ts
import { createRouter, type Router } from "@rivunex/router"

const router = createRouter({ routes: [{ name: "home", path: "/" }] })
router.resolve("/") // Factory results include both methods.

async function warm(adapter: Router) {
  await adapter.prefetch?.("/")
}
```

Keep the inferred factory type or use `BuiltInRouter` when both methods are required.

## Release policy and verification

During this alpha series the candidate must advance the numeric prerelease identifier by one on the same major, minor and patch version. Changing series or promoting to stable requires a separate policy review. Before 1.0 we aim to keep existing imports working and document incompatible changes explicitly. For stable releases, use patch for compatible fixes, minor for compatible additions and major for incompatible changes.

Run these checks from a clean checkout with a fresh output directory outside the repository.

```sh
npm ci --ignore-scripts
npm run build
npm run api:check
npm run release:pack -- --public-candidate /tmp/rivunex-alpha2
npm run release:consumer -- /tmp/rivunex-alpha2
```

The reference in `compatibility/alpha.1.json` comes from tag `0.1.0-alpha.1` at `759fe24df3171c793a4ddc666c3fb44fdf354d2c`. To reproduce it, copy the current `scripts/api-surface.mjs` into the same path in a separate checkout of that tag, install and build there, then run `node scripts/api-surface.mjs --snapshot`. Compare the output with the committed reference. Update the reference only after reviewing a new release.

CI compares runtime names and JavaScript kinds, declaration names, type exports, CSS and CLI entry points. It also compiles a sample alpha.1 app against the workspace and isolated installs. These checks cover selected signatures and behavior. They cannot prove every overload, peer combination, runtime behavior or published registry artifact is compatible.
