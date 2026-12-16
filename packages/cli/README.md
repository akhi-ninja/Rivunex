# @rivunex/cli

> **Preview CLI.** The generated projects target alpha packages. To build a stable web 1.0 app, use the [npm quick start](https://rivunex-akhininjas-projects.vercel.app/docs/getting-started/).

To try the experimental CLI from the repository, run `npm ci --ignore-scripts` and `npm run build`, then use these commands.

```sh
npm run rivunex -- create my-app --template basic
npm run rivunex -- --help
```

The four starter templates are basic (Vite TSX reactive counter), ssg (static SEO output), ssr (Node server-rendered page and health endpoint), and fullstack (SSR plus sample read-only JSON catalog). All are TypeScript projects with typecheck/build scripts. The basic starter enables runtime boundaries. The SSG starter requires a new output directory; it does not delete a previous build. The standalone SSR and fullstack commands bind to loopback. The CLI refuses existing project directories, including empty directories, and requires a trusted parent directory.

### SSR and fullstack entry points

Run `npm run build` and select the entry point that matches the host. Edit routes once in `src/app.ts`.

| Entry | Use |
| --- | --- |
| `build/app.js` | Default export with a Fetch-compatible `fetch(request)` method |
| `build/handler.js` | Default Node HTTP handler for a host-owned listener. Set `SITE_ORIGIN` before import |
| `build/main.js` | Standalone loopback server started by `npm run serve`. Set `PORT` and `SITE_ORIGIN` |

Only the standalone entry starts a server. Forward page and API paths to the same app. Use `GET /api/health` for a basic process check. The fullstack example also exposes `GET /api/products`.

### Project setup

The basic template uses Vite 8 by default. Its single bundle skips the module preload polyfill. If you add code splitting and want preload support on browsers without native module preload, remove the `build.modulePreload.polyfill` override. Existing projects using Vite 7 can keep it. All templates target TypeScript 5.9 and Node 22.13 or newer.

The CLI writes files locally and leaves dependency installation to you. Generated manifests pin Rivunex packages to the 0.1.0-alpha.2 candidate. Use verified local package archives until publication is confirmed. For a local monorepo smoke test, generate a project beneath the repository and use the existing workspace node_modules resolution. Do not use npx to retrieve an unrelated package. Once installed locally, rivunex dev/build/preview/serve/typecheck delegates to the corresponding npm script in the current project. Only run these commands in trusted projects because npm scripts execute application code. doctor checks Node version, manifest, declared packages and basic local resolution without importing application modules; it does not validate version compatibility or security. The SSR/fullstack dev command watches compiled JS, not TypeScript source. No interactive prompt, plugin generator, automatic environment loading, public create-rivunex package, deployment, or full e-commerce/AI template yet.
