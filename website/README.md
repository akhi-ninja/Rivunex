# Rivunex documentation portal

[Getting started](https://rivunex-akhininjas-projects.vercel.app/docs/getting-started/) is the public npm tutorial. This guide is for contributors working on the site itself.

The portal uses Rivunex server rendering and the experimental SSG and SEO workspaces. Its homepage and 15 guide pages are static HTML. A local script adds copy buttons and collapses the guide navigation on small screens. Commands, code and the starter download remain available with JavaScript disabled.

## Build and check

Run these commands from the repository root.

```sh
npm ci --ignore-scripts
npm run build
npm run docs:build
npm run docs:check
```

The default output directory is `website/dist`. The SSG writer requires a new directory. To keep an earlier build, use the same fresh path for both commands, for example `npm run docs:build -- /tmp/rivunex-docs` and `npm run docs:check -- /tmp/rivunex-docs`.

## AI guide

The AI guide loads the [chat example](../examples/ai-chat/README.md) as a separate client bundle. Its scripted provider runs in the browser without credentials or model requests. The site checks verify that only this guide references the bundle. The browser checks cover streaming, follow-up questions, cancellation, text rendering and clearing history.

## Updating the starter

Edit the standalone files in [examples/web-quickstart](../examples/web-quickstart/). The build reads those files for the tutorial, derives npm commands from their manifest and creates `/rivunex-starter.zip` with a fixed list of seven files. The app is separate from the private workspaces. Keep its dependencies aligned with published versions.

Extract the generated archive outside the repository. Run `npm install` and `npm run dev` in the extracted project. Check Increment and Reset, stop the server, then run `npm run build` and `npm run preview` and repeat the same interactions.

## Verification and hosting

The site check covers internal links, release labels, npm links, starter contents, code snippets, metadata and preliminary accessibility. CI also runs [browser checks](../tests/browser/docs.mjs) at 320px and 1280px, including keyboard navigation and clipboard interactions. Automated checks alone cannot establish accessibility conformance.

Vercel uses [vercel.json](../vercel.json) at the repository root and Node.js 22. Local builds use a reserved origin by default. Production uses `RIVUNEX_DOCS_ORIGIN` if set, otherwise `VERCEL_PROJECT_PRODUCTION_URL` with HTTPS. On Vercel, links to guides and package READMEs use the deployed Git commit so they also work before a merge. Local builds fall back to `main`. Preview builds add a `noindex` directive to each page and disallow crawling in `robots.txt`. Serve the generated directory at the origin root with directory index support.
