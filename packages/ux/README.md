# Rivunex UX

**@rivunex/ux 0.1.0** · Initial experimental release. Available [on npm](https://www.npmjs.com/package/@rivunex/ux/v/0.1.0).

```sh
npm install @rivunex/ux@0.1.0
```

Workspace manifests use the existing private development version. This SDK uses published @rivunex/ai 1.2.0 and web core 1.0.0.

Generate a responsive visual prototype using a validated UX document, the Rivunex renderer/compiler and any compatible Rivunex AI client. Create dashboards, product pages and intake forms across industries. Change providers without changing your document or export format.

## Start from a source checkout

```sh
npm ci --ignore-scripts
npm run build
npm run dev:ux
```

Open http://127.0.0.1:4321. The offline sample requires no account. See [local studio setup](../../examples/ux-studio/README.md) and the [UX guide](https://www.rivunex.org/docs/ux/).

## Server-only generation

```ts
import { createUXEngine } from "@rivunex/ux/server";

const ux = createUXEngine({
  provider: "openai", // "anthropic", "gemini", "local", "compatible" or "custom"
  model: process.env.RIVUNEX_UX_OPENAI_MODEL!,
  apiKey: process.env.OPENAI_API_KEY!
});
const { document } = await ux.generate({
  prompt: "Design a project management dashboard"
});
const revision = await ux.generate({
  prompt: "Use a dark high-contrast theme and a compact layout",
  previous: document
});
```

Provider-specific credentials, model IDs, and local or compatible endpoints must come from trusted server configuration. For a custom adapter or an existing guarded AI client/model router, use `{provider: "custom", model, adapter}` or `{client: router}`. There is no automatic provider failover unless explicitly configured on the existing router. The engine supports cancellation, metadata-only AI tracing, limited prompt length and output tokens. Token limits are not a billing cap.

## Client-safe export and preview

```ts
import { parseUXDocument, renderUXPreview, exportUXSource } from "@rivunex/ux";

const design = parseUXDocument(untrustedResponse);
const source = exportUXSource(design); // Experience.tsx and experience.css

// Only use this in a sandboxed iframe with NO permissions.
const frame = document.createElement("iframe");
frame.setAttribute("sandbox", "");
frame.title = "Generated UX preview";
frame.srcdoc = renderUXPreview(design);
```

The exported component can be compiled with the stable Rivunex TSX tooling. Import `Experience` from `./Experience` in a web starter and mount it with `@rivunex/runtime-dom`. Keep the accompanying `experience.css` in the same directory. Review the content and replace placeholder controls with authorized application logic.

The engine supports six section types: hero, metrics, cards, table, form and text. Design tokens use bounded hex colors, spacing density and corner radii. Theme validation checks text/secondary text on both surfaces and accent foreground/background for 4.5:1 contrast. This is not a complete accessibility audit or certification.

No model-generated HTML, JavaScript, CSS, navigation, arbitrary components, external assets, backend, form submission or code execution. Export and preview use the same fixed view tree. Sample figures are illustrative. Model output must be reviewed by the developer; invalid or truncated JSON fails closed. The first release does not yet support image-to-UI or full application generation.

## Hosted trial

Visit [UX Studio](https://www.rivunex.org/docs/ux/) to try free scripted samples or choose OpenAI, Claude or Gemini with a model ID and your own short-lived, restricted API key. The key is submitted once over HTTPS, cleared from the field, never stored by the studio, and used only for the selected provider request. Your provider bills you; use a dedicated test key and revoke it afterward. The brief and any revised design are sent to the provider. Do not submit confidential data. Prefer the local studio if you do not want to transmit credentials to the hosted service.

## Package boundaries

`@rivunex/ux` is browser-safe and exports only validation/rendering; `@rivunex/ux/server` reuses the existing AI adapters and must stay on the server. Existing bundler boundary checking rejects its resolved `.server.js` module. No changes to published web or AI packages. The historical alpha release train excludes UX.
