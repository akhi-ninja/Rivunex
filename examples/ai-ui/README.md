# Rivunex generative UI example

A browser-only demonstration of the AI UI registry, validation and reactive document lifecycle. It uses deterministic sample responses, not live inference. No keys or external model requests.

From a Rivunex source checkout:

```sh
npm ci --ignore-scripts
npm run build
npm run dev:ai-ui
```

Open the URL printed by Vite. Switch between Sales overview, Support queue and Inventory snapshot. The app requests JSON through the existing AI client, validates the whole document, and mounts only the registered metric, bar chart and insight components. The JSON inspector shows the precise validated document. Stop cancels a pending result.

For a production integration, configure `generateAIUI` on an authenticated server with a server-only model client, a trusted registry and request limits. Return the validated JSON document to the browser and validate against the browser's registered component definitions again before rendering. Never expose provider credentials or use unchecked props as HTML, URLs, CSS, code or tool calls. See [AI package documentation](../../packages/ai/README.md).

```sh
npm run build:ai-ui
```

This type-checks and builds the standalone example with the runtime boundary plugin. Run `npm run test:ai-ui` to build and exercise the generated bundle in the DOM test environment.
