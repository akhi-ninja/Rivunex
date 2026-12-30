# Rivunex documentation portal

[Getting started](https://www.rivunex.org/docs/getting-started/) is the public npm tutorial. This guide is for contributors working on the site itself.

The portal uses Rivunex server rendering and the experimental SSG and SEO workspaces. Its homepage, [creator profile](https://www.rivunex.org/about/) and 16 guide pages are static HTML. A local script adds copy buttons and collapses the guide navigation on small screens. Commands, code and the starter download remain available with JavaScript disabled.

## Build and check

Run these commands from the repository root.

```sh
npm ci --ignore-scripts
npm run build
npm run docs:build
npm run docs:check
```

The default output directory is `website/dist`. The SSG writer requires a new directory. To keep an earlier build, use the same fresh path for both commands, for example `npm run docs:build -- /tmp/rivunex-docs` and `npm run docs:check -- /tmp/rivunex-docs`.

## Build with AI

The /build-with-ai/ page generates prompts locally. Its per-page script and stylesheet are isolated from the AI chat and UX Studio bundles. The two additional ZIPs, rivunex-context.md and llms.txt come from [the developer tools](../tools/create-rivunex/README.md). The standalone ZIPs include a snapshot of the web quickstart and compatibility baseline. The ordinary starter is unchanged. The AI starter includes the local memory CLI and an optional read-only MCP lookup. The handoff examples run entirely on sample text. The page has no access to developer files. Run npm run test:build-ai from the repository root to verify scaffolding, instructions, checks and the read-only MCP server.

## AI guide

The AI guide loads the [chat example](../examples/ai-chat/README.md) as a separate client bundle. Its scripted provider runs in the browser without credentials or model requests. The site checks verify that only this guide references the bundle. The browser checks cover streaming, follow-up questions, cancellation, text rendering and clearing history.

## UX Studio guide

The UX Studio includes offline samples and an opt-in live BYOK demo for OpenAI, Anthropic and Gemini. The Node.js route at /api/ux-generate/ accepts same-origin HTTPS JSON and a one-request Authorization credential, limits input/output and time, and returns validated design data. It does not log or persist credentials. The loopback-only [local studio](../examples/ux-studio/README.md) remains separate. Before wider production use, configure Vercel Firewall route-specific rate limits and monitor invocation costs; per-instance concurrency is not a distributed quota.

## Updating the starter

Edit the standalone files in [examples/web-quickstart](../examples/web-quickstart/). The build reads those files for the tutorial, derives npm commands from their manifest and creates `/rivunex-starter.zip` with a fixed list of seven files. The app is separate from the private workspaces. Keep its dependencies aligned with published versions.

Extract the generated archive outside the repository. Run `npm install` and `npm run dev` in the extracted project. Check Increment and Reset, stop the server, then run `npm run build` and `npm run preview` and repeat the same interactions.

## Verification and hosting

The site check covers internal links, release labels, npm links, starter contents, code snippets, metadata and preliminary accessibility. CI also runs [browser checks](../tests/browser/docs.mjs) at 320px and 1280px, including keyboard navigation and clipboard interactions. Automated checks alone cannot establish accessibility conformance.

Vercel uses [vercel.json](../vercel.json) at the repository root and Node.js 22. Local builds use a reserved origin by default. Production uses `RIVUNEX_DOCS_ORIGIN` if set, otherwise the official origin, `https://www.rivunex.org/`. On Vercel, links to guides and package READMEs use the deployed Git commit so they also work before a merge. Local builds fall back to `main`. Preview builds add a `noindex` directive to each page, exclude every page from the sitemap and disallow crawling in `robots.txt`. Serve the generated directory at the origin root with directory index support.

## Search indexing after deployment

Use `VERCEL_ENV=production npm run docs:build -- /tmp/rivunex-production` and `VERCEL_ENV=production npm run docs:check -- /tmp/rivunex-production` to test the indexable build locally. The canonical links, social URLs and sitemap use Vercel’s trailing-slash routes. Each page includes a branded 1200 × 630 JPEG social card, accessible image descriptions, Open Graph and X/Twitter metadata, and structured data. Update the versioned image filename and metadata together when replacing the artwork so platforms can refresh their cached preview.

After deployment, check that [the social card](https://www.rivunex.org/rivunex-social-v1.jpg) is publicly accessible as a JPEG and that the production homepage has absolute HTTPS image URLs in its HTML. Refresh cached previews with LinkedIn Post Inspector or Meta Sharing Debugger where applicable; individual messaging apps may retain an older preview temporarily.

If the [Google Search Console URL-prefix property](https://search.google.com/search-console?resource_id=https%3A%2F%2Fwww.rivunex.org%2F) needs verification, choose the [HTML tag method](https://support.google.com/webmasters/answer/9008080). Set `GOOGLE_SITE_VERIFICATION` in Vercel's Production environment to just the tag's `content` value. The next production build includes it on the homepage only. Click **Verify** after deployment and keep the value configured for subsequent builds.

Once deployed, confirm that [the homepage](https://www.rivunex.org/) and [the profile](https://www.rivunex.org/about/) return 200 without a `noindex` header. In the verified property, submit [sitemap.xml](https://www.rivunex.org/sitemap.xml) and inspect those two URLs. Test each live URL and request indexing. Use the URL Inspection report to check the canonical URL Google selected. Keep previews out of Search Console.
