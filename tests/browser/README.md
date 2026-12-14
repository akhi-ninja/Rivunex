# Real-browser integration

A production Vite fixture tests Rivunex DOM signals, keyed node identity, accessible controlled input, browser history and route outlets, SSR-generated hydration markers, preserved element identity, conditional hydration updates, listener disposal, IndexedDB queue persistence and preliminary accessibility checks in Chromium, Firefox and WebKit via Playwright.

Playwright uses a private manifest and lockfile in `tests/browser/tools`. Run these commands from the repository root in Bash.

```sh
node scripts/verify-lockfile.mjs
npm ci --ignore-scripts
export RIVUNEX_BROWSER_TOOLS="$PWD/tests/browser/tools"
npm ci --prefix "$RIVUNEX_BROWSER_TOOLS" --ignore-scripts
node "$RIVUNEX_BROWSER_TOOLS/node_modules/playwright/cli.js" install chromium firefox webkit
npm run build
npm run build:browser-fixture
npm run test:browser
```

CI copies the same manifest and lockfile to a temporary directory and installs browser system dependencies there on the runner. Browser downloads require network access. The suite serves local assets and tests live edits against a temporary copy of the hot update example.

This is a functional smoke suite, not a full cross-browser certification, visual regression suite, performance benchmark or WCAG audit. Initial workflow results need verification; native SDK tests remain separate. The new workflow is not automatically a required branch check; configure it after successful runs.
