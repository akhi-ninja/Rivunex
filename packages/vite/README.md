# @rivunex/vite

Experimental Vite 7 plugin. Use Node 22.13+ and build workspace packages before running the example.

```js
import {defineConfig} from "vite";
import {rivunex} from "@rivunex/vite";
export default defineConfig({plugins:[rivunex()]});
```

The pre-transform handles .jsx and .tsx, skips node_modules, virtual IDs and asset queries, selects the server target for SSR and DOM by default for client builds. Set clientTarget to "hydration" for a hydration entry graph; targetFor can explicitly override individual modules. Include/exclude predicates scope transforms. Compiler warnings/errors reach Vite diagnostics and source maps are returned to Vite. Development updates default to full-page reload. Explicit HMR is opt-in (see below). Vite provides production bundling and dynamic-import splitting.

From repository root: npm install, npm run build, npm run dev:example, or npm run build:example. The counter is a browser-only example. No automatic SSR server, island manifest, automatic semantic typechecking, automatic runtime boundary enforcement or production deployment adapter yet. Do not expose secrets in browser modules. Vite is a development/build tool, not a Rivunex browser runtime dependency.


## Explicit runtime boundary plugin

```ts
import {rivunex,runtimeBoundaries} from "@rivunex/vite";
export default {plugins:[runtimeBoundaries(),rivunex()]};
```

The opt-in plugin checks bare imports, resolved module IDs and transformed modules in Vite client and SSR graphs. Browser graphs reject known Node builtins, server-only Rivunex package entry points, conventional *.server.ts(x) files and server-only directories. SSR graphs reject *.client.ts(x) and client-only directories. Shared server/contracts and server/client entry points are permitted in browsers. Custom predicates extend the deny policy. Diagnostics use RIV-BOUNDARY-001. Transitive imports and literal dynamic imports are checked when visited by Vite.

This is a defensive build-time convention, not a sandbox or comprehensive secret scanner. Externalized dependencies, opaque dynamic imports, custom virtual modules, other build tools, alternate aliases and dependencies that bypass normal resolution may evade checks. Do not place secrets in shared code or Vite public environment variables. Keep server credentials in server-only runtime configuration. The plugin does not inspect emitted bundles for secret values, automatically split server actions, or change Vite environment-variable semantics. Production and development integrations require review; enforcement is opt-in to preserve compatibility.

For opt-in JSX semantic types run tsc --noEmit with jsx: react-jsx and jsxImportSource: @rivunex/compiler (or its jsx-server / jsx-hydration subpath). Use Rivunex for actual emission. Vite still transpiles without semantic checking.


## Explicit state-preserving root HMR

Set rivunex({hmr:"explicit"}) to allow Vite's native dependency HMR propagation. A stable entry module must explicitly accept its component dependency with a literal import.meta.hot.accept("./App.tsx", callback). Use mountHot and replaceHotRoot from @rivunex/runtime-dom/hot. See examples/vite-hot; run npm run dev:hot-example after building the workspace. The root remounts and disposes prior owners, DOM nodes, effects and listeners; only values in explicitly keyed state.signal calls persist. Version keys when changing value shape. No automatic state inference, nested component preservation, DOM/focus preservation, SSR/hydration HMR, or compiler-driven refresh yet. Missing exports and mount failures invalidate the module, allowing Vite to propagate or reload. Unaccepted updates use Vite's normal fallback. Keep the default reload mode for existing apps. Do not put secrets in hot state. Browser HMR transport behavior still needs end-to-end verification; unit tests exercise replacement semantics and plugin mode.
