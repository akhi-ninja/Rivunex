# Rivunex

<img src="website/logo.svg" alt="Rivunex logo" width="64" height="64">

**One framework. Every platform. Every runtime.**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Rivunex is an experimental TypeScript framework targeting fine-grained reactive web, server and native mobile applications, with standalone state management and optional AI tooling. No traditional virtual DOM or dependency on React or Vue is planned.

[Documentation](https://rivunex-akhininjas-projects.vercel.app/) · [Sponsor Rivunex](https://github.com/sponsors/akhi-ninja)

Rivunex is in developer preview. The [web 1.0 candidate](docs/releases/web-1.0.md) covers ten packages for browser applications and server rendering. Publication is pending. See the [web release plan](docs/web-stability.md) for testing and upgrade guidance.

<!-- platinum:start -->
## Platinum Sponsor

[![MYC.dev — Official Platinum Sponsor of Rivunex](https://raw.githubusercontent.com/akhi-ninja/Rivunex/main/website/myc-platinum.svg)](https://myc.dev/)

Thank you to [**MYC.dev**]([https://myc.dev/](https://myc.dev/signup?ref=v1.RevC9YAkRKaMRbydArEU0Jhk26jx_3LSDc7rT_MFYhTGxuC6nOz8rorTZA), the official Platinum Sponsor of Rivunex. MYC.dev helps you build websites, full-stack web apps and native mobile apps with AI.
<!-- platinum:end -->

## Vision

- Lightweight signal-driven core and direct rendering.
- Server rendering, static generation and technical SEO.
- Standalone state and store management with framework adapters.
- Platform-neutral component contracts for native iOS and Android.
- Optional AI SDK and AI-aware compiler tooling.

Experimental implementations now exist for these areas; see the guides and package documentation for supported subsets and limitations.

## Development example

Run `npm ci --ignore-scripts`, `npm run build`, and `npm run dev:example` to start the experimental Vite counter. See [Vite integration](packages/vite/README.md). Packages remain private development workspaces.

## Experimental project CLI

After building the workspace, run `npm run rivunex -- create my-app --template basic`. See [CLI documentation](packages/cli/README.md) for basic, SSR, SSG and full-stack starters and local package setup.

## Community

Contributions of code, tests, documentation, accessibility feedback and architecture proposals are welcome. Read the [contributor guide](CONTRIBUTING.md), [code of conduct](CODE_OF_CONDUCT.md), [governance](GOVERNANCE.md) and [security policy](SECURITY.md).

Licensed under the [MIT License](LICENSE).

## Developer-preview packaging

See [npm release preparation](docs/npm-release-plan.md) for the release process, private tarball inspection and public release prerequisites. No npm packages are published by the preparation commands. See the [first developer-preview candidate release notes](docs/releases/0.1.0-alpha.1.md).

## Documentation portal

Build the framework-powered documentation site with `npm run build` and `npm run docs:build`. See [website instructions](website/README.md). The portal is built using Rivunex's own server runtime and SSG. [Read the documentation](https://rivunex-akhininjas-projects.vercel.app/).
