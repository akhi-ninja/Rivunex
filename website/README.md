# Rivunex documentation portal

A dependency-light static website built with Rivunex server mount instructions, SSG, SEO and preliminary accessibility tooling. The portal has a responsive dark theme, homepage, grouped documentation navigation, 14 guides/reference pages, static code examples and a package inventory generated from workspace manifests. Examples are illustrative, not interactive execution sandboxes. The website deliberately states experimental/unpublished status and native verification limitations.

From the repository root:

```sh
npm install --ignore-scripts
npm run build
npm run docs:build
npm run docs:check
```

The default output is website/dist and must not already exist (SSG refuses overwrites). Choose a new directory via npm run docs:build -- /tmp/rivunex-docs and pass the same path to docs:check. Serve the generated directory with any static HTTP server that supports directory index files. The build defaults to a reserved preview origin and noindex/robots disallow; set RIVUNEX_DOCS_ORIGIN to the real approved HTTPS origin for a public deployment. Root-relative links require hosting at the origin root. No domain, hosting deployment, live search, analytics, interactive playground or full API signature generator is configured. CI builds and checks HTML, internal links, basic SEO and preliminary accessibility, not visual rendering or comprehensive accessibility conformance.
