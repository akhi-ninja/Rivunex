# @rivunex/vite

Experimental Vite 7 plugin. Use Node 22.13+ and build workspace packages before running the example.

```js
import {defineConfig} from "vite";
import {rivunex} from "@rivunex/vite";
export default defineConfig({plugins:[rivunex()]});
```

The pre-transform handles .jsx and .tsx, skips node_modules, virtual IDs and asset queries, selects the server target for SSR and DOM by default for client builds. Set clientTarget to "hydration" for a hydration entry graph; targetFor can explicitly override individual modules. Include/exclude predicates scope transforms. Compiler warnings/errors reach Vite diagnostics and source maps are returned to Vite. Development updates perform a full-page reload, not state-preserving HMR. Vite provides production bundling and dynamic-import splitting.

From repository root: npm install, npm run build, npm run dev:example, or npm run build:example. The counter is a browser-only example. No automatic SSR server, island manifest, JSX semantic typing, server/client import boundary enforcement or production deployment adapter yet. Do not expose secrets in browser modules. Vite is a development/build tool, not a Rivunex browser runtime dependency.
