# @rivunex/vite

[Web 1.0.0 on npm](https://www.npmjs.com/package/@rivunex/vite/v/1.0.0) · [Quick start](https://rivunex-akhininjas-projects.vercel.app/docs/getting-started/) · [TSX components](https://rivunex-akhininjas-projects.vercel.app/docs/components/)

```sh
npm install --save-dev @rivunex/vite@1.0.0
```

TSX plugin for Vite 7 and 8. New browser starters use Vite 8. Existing Vite 7 projects can keep their current configuration. Use Node.js 24 or Node.js 22.x from 22.13 onward.

```js
import {defineConfig} from "vite";
import {rivunex} from "@rivunex/vite";
export default defineConfig({plugins:[rivunex()]});
```

The pre-transform handles .jsx and .tsx, skips node_modules, virtual IDs and asset queries, selects the server target for SSR and DOM by default for client builds. Set clientTarget to "hydration" for a hydration entry graph; targetFor can explicitly override individual modules. Include/exclude predicates scope transforms. Compiler warnings/errors reach Vite diagnostics and source maps are returned to Vite. Development updates default to full-page reload. Explicit HMR is opt-in (see below). Vite provides production bundling and dynamic-import splitting.

To try the repository example, run `npm ci --ignore-scripts` and `npm run build` from the root, then `npm run dev:example` or `npm run build:example`. The counter is a browser-only example. No automatic SSR server, island manifest, automatic semantic typechecking, automatic runtime boundary enforcement or production deployment adapter yet. Do not expose secrets in browser modules. Vite is a development/build tool, not a Rivunex browser runtime dependency.


## Explicit runtime boundary plugin

```ts
import {rivunex,runtimeBoundaries} from "@rivunex/vite";
export default {plugins:[runtimeBoundaries(),rivunex()]};
```

The opt-in plugin checks bare imports, resolved module IDs and transformed modules in Vite client and SSR graphs. Browser graphs reject known Node builtins, server-only Rivunex package entry points, conventional *.server.ts(x) files and server-only directories. SSR graphs reject *.client.ts(x) and client-only directories. Shared server/contracts and server/client entry points are permitted in browsers. Custom predicates extend the deny policy. Diagnostics use RIV-BOUNDARY-001. Transitive imports and literal dynamic imports are checked when visited by Vite.

This is a defensive build-time convention, not a sandbox or comprehensive secret scanner. Externalized dependencies, opaque dynamic imports, custom virtual modules, other build tools, alternate aliases and dependencies that bypass normal resolution may evade checks. Do not place secrets in shared code or Vite public environment variables. Keep server credentials in server-only runtime configuration. The plugin does not inspect emitted bundles for secret values, automatically split server actions, or change Vite environment-variable semantics. Production and development integrations require review; enforcement is opt-in to preserve compatibility.

For opt-in JSX semantic types run tsc --noEmit with jsx: react-jsx and jsxImportSource: @rivunex/compiler (or its jsx-server / jsx-hydration subpath). Use Rivunex for actual emission. Vite still transpiles without semantic checking.


## Explicit state-preserving root HMR

Set rivunex({hmr:"explicit"}) to allow Vite's native dependency HMR propagation. A stable entry module must explicitly accept its component dependency with a literal import.meta.hot.accept("./App.tsx", callback). Use mountHot and replaceHotRoot from @rivunex/runtime-dom/hot. See examples/vite-hot; run npm run dev:hot-example after building the workspace. The root remounts and disposes prior owners, DOM nodes, effects and listeners; only values in explicitly keyed state.signal calls persist. Version keys when changing value shape. Automatic state inference, nested component preservation, DOM identity preservation and SSR/hydration HMR remain unsupported. Missing exports and mount failures invalidate the module, allowing Vite to propagate or reload. Unaccepted updates use Vite's normal fallback. Keep the default reload mode for existing apps. Do not put secrets in hot state. The browser integration suite edits a temporary copy of the hot example through a live Vite server.

### Keep editing a field across a hot update

Bind the value to a keyed hot signal and give the input a stable, unique `data-rv-focus` value. The key identifies the replacement element within the mounted root. Use a dedicated container for each root.

```tsx
import type { HotComponent } from "@rivunex/runtime-dom/hot";

export const App: HotComponent<{}> = (_props, state) => {
  const draft = state.signal("draft:v1", "");
  return <input aria-label="Draft" data-rv-focus="draft" value={draft()}
    onInput={(event: Event) => draft.set((event.target as HTMLInputElement).value)} />;
};
```

Focus returns when exactly one replacement matches and focus has fallen back to the document body. Compatible text controls also recover the selection. Keyed values are copied into a new map for each replacement so stale signal writes cannot overwrite the current map. Treat object values as immutable because their references are shared. Failed replacements leave the saved map intact and still invalidate the module.

### Compile cache and diagnostics

The dev server caches up to 32 successful transforms per plugin instance. Repeated requests must match the normalized file path, target and source exactly. A changed source is recompiled. Set `rivunex({ devCacheSize: 0 })` to disable the cache. Production builds bypass it. This reduces repeat compilation work when Vite requests the same transform again.

Vite receives compiler offsets for source frames. A spread attribute diagnostic such as RIV-COMP-001 includes a suggestion to pass individual attributes. An event handler diagnostic such as RIV-COMP-006 shows how to pass a function.
