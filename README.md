# Rivunex

<img src="website/logo.svg" alt="Rivunex logo" width="64" height="64">

**One framework. Every platform. Every runtime.**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

[Rivunex](https://www.rivunex.org/) is an open-source TypeScript framework for reactive web apps created by [**Akhil Gopinath**](https://www.rivunex.org/about/) ([@akhi-ninja](https://github.com/akhi-ninja)). Read signals in TSX, update the DOM directly and render HTML on the server. **Web 1.0.0 is available on npm** for [ten packages](docs/releases/web-1.0.md). **[Rivunex AI 1.2.0](https://www.npmjs.com/package/@rivunex/ai/v/1.2.0)** and the experimental **[Rivunex UX 0.1.0](https://www.npmjs.com/package/@rivunex/ux/v/0.1.0)** are available separately on npm.

[Getting started](https://www.rivunex.org/docs/getting-started/) · [Package reference](https://www.rivunex.org/docs/packages/) · [Release notes](docs/releases/web-1.0.md) · [Sponsor Rivunex](https://github.com/sponsors/akhi-ninja)

## Quick start

Use Node.js 24 with npm or Node.js 22.x from 22.13 onward. [Download the starter ZIP](https://www.rivunex.org/rivunex-starter.zip), extract it, then open a terminal in the folder containing `package.json`.

```sh
npm install
npm run dev
```

Open the URL printed by Vite. Click **Increment** twice, then **Reset**. Edit `main.tsx` to change the heading. Stop the server with Ctrl+C to build and preview the app.

```sh
npm run build
npm run preview
```

The build typechecks the app and writes the production files to `dist/`. Deploy the contents of that directory to a static host. The [starter source](examples/web-quickstart/) and the [step-by-step guide](https://www.rivunex.org/docs/getting-started/) also show how to start with an empty directory.

## Build with AI

[Developer tools and setup](tools/create-rivunex/README.md) · [Build with AI](https://www.rivunex.org/build-with-ai/)

Give Codex, Claude Code, Cursor and GitHub Copilot project instructions, or add the portable reference to a ChatGPT Project. From this checkout, create an app with `node tools/create-rivunex/cli.mjs ../my-app --ai`. Preview guidance for an existing Rivunex app with `node tools/create-rivunex/cli.mjs --init-ai ../my-app --dry-run`. The tools include an optional local MCP documentation server and require no model key. This preview is separate from the runtime AI SDK.

In the AI starter, save a decision with `npm run memory -- add decision "Each member can book a workshop only once."`. To continue in another assistant, review `npm run --silent memory -- handoff claude` or replace `claude` with `codex`, `chatgpt`, `copilot` or `cursor`. Notes stay in the project unless you share them or grant access to a tool. Keep sensitive data out of notes.

## Install in a Vite project

In a Vite 7 or 8 project with TypeScript, install the runtime and TSX tools.

```sh
npm install --save-exact @rivunex/core@1.0.0 @rivunex/runtime-dom@1.0.0
npm install --save-dev --save-exact @rivunex/compiler@1.0.0 @rivunex/vite@1.0.0
```

Register `rivunex()` from `@rivunex/vite` in your [Vite configuration](examples/web-quickstart/vite.config.mjs). Apply the [TypeScript JSX settings](examples/web-quickstart/tsconfig.json), provide a root element with `id="app"` and load the [TSX entry](examples/web-quickstart/main.tsx) as a module.

<!-- platinum:start -->
## Platinum Sponsor

[![MYC.dev — Official Platinum Sponsor of Rivunex](https://raw.githubusercontent.com/akhi-ninja/Rivunex/main/website/myc-platinum.svg)](https://myc.dev/)

Thank you to [**MYC.dev**](https://myc.dev/signup?ref=v1.RevC9YAkRKaMRbydArEU0Jhk26jx_3LSDc7rT_MFYhTGxuC6nOz8rorTZA), the official Platinum Sponsor of Rivunex. MYC.dev helps you build websites, full-stack web apps and native mobile apps with AI.
<!-- platinum:end -->

## Web 1.0 and experimental features

The stable packages cover reactivity, component ownership, state, rendering, hydration, routing, TSX compilation and Vite. See the [migration guide](docs/releases/web-1.0.md#upgrade-an-application) and [public npm verification](https://github.com/akhi-ninja/Rivunex/actions/runs/49906904531).

The CLI still targets preview packages. Native hosts, AI provider adapters, framework adapters, the application server, static generation, SEO helpers, UI, accessibility tooling and offline sync remain experimental. See the [roadmap](ROADMAP.md).

## Rivunex AI 1.2.0

The optional [@rivunex/ai package](https://www.npmjs.com/package/@rivunex/ai/v/1.2.0) works with Rivunex web 1.0.0. Add it to your app with `npm install @rivunex/ai@1.2.0`. See the [interactive guide](https://www.rivunex.org/docs/ai/).

The [AI 1.2.0 release notes](docs/releases/ai-1.2.md) cover model routing, validated generative UI, agent workflows, tracing, RAG, scoped memory and governance. Provider adapters remain experimental.

After building the workspace, run `npm run dev:ai` and open http://127.0.0.1:4317/. Start with sample replies or configure a server-side OpenAI, Anthropic, Gemini or local model. See the [chat example](examples/ai-chat/README.md) and [AI SDK reference](packages/ai/README.md). The web 1.0 starter remains independent of AI.

## Rivunex UX 0.1.0

Try the [UX Studio](https://www.rivunex.org/docs/ux/) with free scripted layouts or live OpenAI, Claude and Gemini using your own temporary provider key. Preview desktop/mobile, revise designs and export editable TSX/CSS/JSON. Run the [local studio](examples/ux-studio/README.md) for server-configured providers, including local and compatible models. The independent experimental [UX 0.1.0 SDK](https://www.npmjs.com/package/@rivunex/ux/v/0.1.0) targets published AI 1.2.0. Install it with `npm install @rivunex/ux@0.1.0`. See the [verified release notes](docs/releases/ux-0.1.md).

## Working on the framework

Clone this repository for framework development. From the root, run `npm ci --ignore-scripts`, `npm run build`, then `npm run dev:example`. Source workspaces use private development versions. The [website](website/README.md) uses Rivunex server rendering and static generation. Maintainers can find the release checks in the [web release guide](docs/web-stability.md).

## Community

Contributions of code, tests, documentation, accessibility feedback and architecture proposals are welcome. Read the [contributor guide](CONTRIBUTING.md), [code of conduct](CODE_OF_CONDUCT.md), [governance](GOVERNANCE.md) and [security policy](SECURITY.md).

Licensed under the [MIT License](LICENSE).
