# Real-browser integration

A production Vite fixture tests Rivunex DOM signals, keyed node identity, accessible controlled input, browser history and route outlets, SSR-generated hydration markers, preserved element identity, conditional hydration updates, listener disposal, IndexedDB queue persistence and preliminary accessibility checks in Chromium, Firefox and WebKit via Playwright.

The separate Browser integration workflow uses the committed framework lockfile. Playwright is intentionally isolated from runtime/workspace dependencies and pinned to 1.58.2; its own transitive resolution is not yet committed. Browser downloads and OS dependencies require network access. For local runs, install that version into a separate directory, install the three browsers with its CLI, set RIVUNEX_BROWSER_TOOLS to the directory and run npm run build, npm run build:browser-fixture and npm run test:browser. The test serves only local build assets on loopback. No external application or credentials are required.

This is a functional smoke suite, not a full cross-browser certification, visual regression suite, performance benchmark or WCAG audit. Initial workflow results need verification; native SDK tests remain separate. The new workflow is not automatically a required branch check; configure it after successful runs.
