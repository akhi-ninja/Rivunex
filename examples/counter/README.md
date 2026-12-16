# Counter example

This counter uses a local framework build. For a standalone app with published packages, see the [npm quick start](https://rivunex-akhininjas-projects.vercel.app/docs/getting-started/).

After `npm ci --ignore-scripts` and `npm run build`, serve the repository root over HTTP using a local static development server. Open examples/counter/index.html. The import map resolves built workspace packages directly; no bundler is required. Do not expose the repository root as a production web server.
