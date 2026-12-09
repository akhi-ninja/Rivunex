# @rivunex/cli

Experimental dependency-free Node CLI. From the Rivunex repository run npm install and npm run build, then:

```sh
npm run rivunex -- create my-app --template basic
npm run rivunex -- --help
```

The four starter templates are basic (Vite TSX reactive counter), ssg (static SEO output), ssr (Node server-rendered page and health endpoint), and fullstack (SSR plus sample read-only JSON catalog). All are TypeScript projects with typecheck/build scripts. The basic starter enables runtime boundaries. The SSG starter requires a new output directory; it does not delete a previous build. SSR/fullstack bind to loopback. The CLI refuses existing project directories, including empty directories, and requires a trusted parent directory.

Packages are private workspaces and not published. The CLI intentionally does not install dependencies, fetch remote templates, initialize Git or execute generated code. Generated package versions refer to local 0.0.1 workspaces; users must arrange local workspace links or a trusted private registry. For a local monorepo smoke test, generate a project beneath the repository and use the existing workspace node_modules resolution. Do not use npx to retrieve an unrelated package. Once installed locally, rivunex dev/build/preview/serve/typecheck delegates to the corresponding npm script in the current project. Only run these commands in trusted projects because npm scripts execute application code. doctor checks Node version, manifest, declared packages and basic local resolution without importing application modules; it does not validate version compatibility or security. The SSR/fullstack dev command watches compiled JS, not TypeScript source. No interactive prompt, plugin generator, automatic environment loading, public create-rivunex package, deployment, or full e-commerce/AI template yet.
