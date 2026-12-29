# Rivunex AI Migrate — React, Vue and Angular source preview

**Experimental 0.1.0, private and not published to npm.** This independent tool lives outside the stable packages and release pipelines. React supports a narrow project layout; Vue and Angular support a conservative single-component subset. Svelte, legacy frameworks and multi-component apps need future adapter work.

## Start locally

Use Node >=22.13 and a trusted Rivunex source checkout:

```sh
npm ci --ignore-scripts
npm run build
node tools/migrate/src/bin.mjs analyze ./react-app
node tools/migrate/src/bin.mjs migrate ./react-app --out ./rivunex-app
node tools/migrate/src/bin.mjs migrate ./App.vue --out ./rivunex-vue
node tools/migrate/src/bin.mjs migrate ./app.component.ts --out ./rivunex-angular
```

The input can be a single App.tsx/App.jsx, a simple React/Vite project, a Vue .vue file or Angular .ts component. Vue and Angular project folders are not supported yet. The CLI creates a new output directory (parent must exist) and never overwrites your project or an existing destination. It does not execute the source, install dependencies, or deploy. Add `--json` for a machine-readable report. Exit 0 means static candidate; 2 means review required; 1 means invalid input or error.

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

## Vue and Angular component previews

- Vue: a single <code>&lt;script setup lang="ts"&gt;</code> (or untyped script setup), importing only `ref`, with primitive literal state declarations and one native template root. Supports scalar interpolation, static allowlisted attributes, `:disabled` / `:hidden`, and `@click` assignments on buttons.
- Angular: one exported `App` or `AppComponent` importing only `Component`, with `selector: "app-root"`, `standalone: true`, an inline literal template and primitive untyped fields. Supports scalar interpolation, static allowlisted attributes, `[disabled]` / `[hidden]`, and `(click)` assignments on buttons.
- Both are parsed into a validated native template intermediate; the same Rivunex compiler and structure checks run afterward. Directives, loops, conditionals that change DOM structure, nested components, services, effects, external styles/templates, and additional imports require review. Do not remove features merely to pass conversion.
- The hosted demo shows an independent interactive reference of the source sample and a real build-time compiled Rivunex candidate. It does not execute the original framework runtime or arbitrary API code. The preview bundle only mounts known samples whose generated code digest matches the actual migration response.

## Six coordinated agents
The Rivunex AI workflow gives each stage the previous stage's result.
1. **Discovery:** parses source components and records unsupported constructs.
2. **Migration:** constructs a deterministic signal-based candidate.
3. **Integration:** checks dependency, entry-point and stylesheet constraints.
4. **UX:** compares normalized native template structure and text/attribute positions.
5. **Testing:** invokes the Rivunex compiler; verifies structure.
6. **Repair:** normalizes known attribute aliases, recompiles and blocks remaining issues.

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


### Complete React project walkthrough

The [official project migration walkthrough](https://www.rivunex.org/migrate/#project-migration-demo) uses a complete, fixed React/Vite sprint-review project. Its seven source files are read by the same project reader used by the CLI, run through the six-stage workflow, then serialized into the same ten output files as local migration. Inspect the file explorer to compare the original and generated component, entry point, dependencies, styles, HTML and configuration; the complete source and target ZIPs contain exactly those files. Both embedded applications are independent production Vite builds of the real source and generated projects. The server runs the deterministic migration for each request, checks the result against the prebuilt project's complete file digest, and never executes user-provided code or makes a paid model call. This is a supported single-component React project, not unrestricted conversion of arbitrary multi-component applications. Vue and Angular remain component previews.
