# Rivunex AI Migrate — React source preview

**Experimental 0.1.0, private and not published to npm.** This independent tool lives outside the stable packages and release pipelines. React is the first adapter; Vue, Angular, Svelte, legacy frameworks and multi-component apps need future adapter work.

## Start locally

Use Node >=22.13 and a trusted Rivunex source checkout:

```sh
npm ci --ignore-scripts
npm run build
node tools/migrate/src/bin.mjs analyze ./react-app
node tools/migrate/src/bin.mjs migrate ./react-app --out ./rivunex-app
```

The input can be a single App.tsx/App.jsx or a simple React/Vite project. The CLI creates a new output directory (parent must exist) and never overwrites your project or an existing destination. It does not execute the source, install dependencies, or deploy. Add `--json` for a machine-readable report. Exit 0 means static candidate; 2 means review required; 1 means invalid input or error.

A project must have exactly one src/App.tsx or App.jsx, one src/main.tsx or main.jsx, React and React DOM as the only runtime dependencies, a simple Vite HTML shell, and optional local asset-free CSS. The accepted root entry is the standard single App render, optionally StrictMode, with one-line imports:

```tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
```

A standard Vite React plugin configuration or no Vite configuration is accepted. Extra source, assets, runtime dependencies, custom bootstrap, external CSS URLs and custom Vite configuration are blocked rather than silently discarded. Remove or migrate such functionality deliberately before retrying; not every stock Vite template is supported.

Supported components have a default-exported zero-prop App function with primitive literal useState, scalar expressions, native JSX from an allowlist, and inline button callbacks with one setter. Custom components, effects, refs, complex state, props, router, API calls, context, form behavior, and unsupported JSX are flagged for review. Read the report rather than assuming full React compatibility.

## Six coordinated agents
The Rivunex AI workflow gives each stage the previous stage's result.
1. **Discovery:** parses React source and records unsupported constructs.
2. **Migration:** constructs a deterministic signal-based candidate.
3. **Integration:** checks dependency, entry-point and stylesheet constraints.
4. **UX:** compares native JSX structure and text/attribute positions.
5. **Testing:** invokes the Rivunex compiler; verifies structure.
6. **Repair:** normalizes known React attribute aliases, recompiles and blocks remaining issues.

These are bounded workflow agents, not six paid LLM calls. The hosted [sample demo](https://www.rivunex.org/migrate/) runs the same workflow on built-in fixtures without provider keys or arbitrary source uploads.

## Optional model review
By default all work stays local. To send source and proposed conversion to a selected external provider, supply your own environment key and explicit consent:

```sh
node tools/migrate/src/bin.mjs analyze ./react-app --ai --provider openai --model YOUR_MODEL_ID --allow-source-sharing
```

Providers: `openai` (`OPENAI_API_KEY`), `anthropic` (`ANTHROPIC_API_KEY`), `gemini` (`GEMINI_API_KEY`). Set the key securely outside the command line. Select a model ID available in your account. One bounded advisory call is made; your provider may charge you. Do not share confidential source without authorization. Advice is never executed or applied and does not remove blockers. Calls can fail without changing deterministic checks.

## Verify the generated candidate
The new folder includes source, pinned Rivunex web 1.0.0 dependencies, a Vite configuration and migration-report.json. Review the report. Then, from the generated directory:

```sh
npm install --ignore-scripts
npm run build
npm run dev
```

Run original-vs-migrated tests, browser interactions, CSS and accessibility review before deploying. Compiler and structural checks do not guarantee type, behavior, performance or visual equivalence. There is no bug-free guarantee; use your own test suite and review. Source tree and stable packages remain unchanged.

## Tests
After the root build: `node --test tools/migrate/test/*.test.mjs`.
