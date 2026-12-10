// Curated guides, intentionally separate from rendering and deployment.
export const sections=[
{slug:"getting-started",title:"Getting started",group:"Start here",description:"Build your first Rivunex application from the development workspace.",blocks:[
["p","Rivunex is an experimental MIT-licensed TypeScript framework. Packages are private development workspaces; public npm installation is not available yet."],
["h","Build from source"],["code","git clone https://github.com/akhi-ninja/Rivunex.git\ncd Rivunex\nnpm install --ignore-scripts\nnpm run build\nnpm run dev:example"],
["h","Create a project"],["code","npm run rivunex -- create my-app --template basic"],
["p","The CLI creates starter files without overwriting an existing project. Its templates require local workspace package setup until packages are published."],["link","CLI documentation","packages/cli/README.md"]]},
{slug:"reactivity",title:"Signals and reactivity",group:"Core concepts",description:"Fine-grained state, computed values and owned effects.",blocks:[
["p","Signals are callable readers. Writes invalidate dependent computations; effects run synchronously after batching. No component-wide virtual DOM diff is required."],
["code",'import { signal, computed, effect, batch } from "@rivunex/core";\nconst count = signal(0);\nconst doubled = computed(() => count() * 2);\nconst stop = effect(() => console.log(doubled()));\nbatch(() => { count.set(1); count.set(2); });\nstop();\ndoubled.dispose();'],
["h","Ownership"],["p","Use component owners and cleanup functions to release subscriptions and other resources. Computed functions should be pure."],["link","Reactivity reference","packages/reactivity/README.md"]]},
{slug:"state",title:"State management",group:"Core concepts",description:"Standalone stores and optional framework adapters.",blocks:[
["code",'import { createStore } from "@rivunex/store";\nconst store = createStore(() => ({ count: 0 }));\nconst stop = store.subscribe(() => console.log(store.getState()));\nstore.setState(s => ({ count: s.count + 1 }));\nstop();\nstore.destroy();'],
["p","Stores use immutable snapshot conventions. Create stores per request for SSR. Optional React, Vue, Angular and Svelte adapters are separate packages, not core dependencies."],["link","Store reference","packages/store/README.md"]]},
{slug:"components",title:"Components and UI",group:"Core concepts",description:"Direct mount instructions, TSX and reusable UI contracts.",blocks:[
["code",'import { signal } from "@rivunex/core";\nimport { mount } from "@rivunex/runtime-dom";\nconst App = () => {\n  const count = signal(0);\n  return <button type="button" onClick={() => count.update(n => n + 1)}>{count()}</button>;\n};\nmount(document.querySelector("#app")!, App, {});'],
["p","Use the Rivunex Vite plugin to compile TSX. TypeScript JSX settings provide opt-in semantic checking; do not use tsc JSX emission for the type-only JSX entry points."],
["h","Universal UI"],["p","The optional UI package provides Text, Button, Input, Stack, Container, Card and Theme via DOM and server adapters. Native mappings use explicit native host contracts."],["link","Compiler reference","packages/compiler/README.md"],["link","UI reference","packages/ui/README.md"]]},
{slug:"routing",title:"Routing and full-stack",group:"Web & server",description:"Named routes, guards, server middleware and typed actions.",blocks:[
["code",'import { createRouter } from "@rivunex/router";\nconst router = createRouter({ routes: [\n  { name: "home", path: "/" },\n  { name: "product", path: "/products/:id" }\n] });\nawait router.navigate(router.href("product", { id: "123" }));'],
["p","The Fetch-compatible server supports method routing, request-local middleware, bounded JSON parsing and explicit authorization. Server actions require input/output validation and same-origin checks. Applications still own identity verification and authorization policies."],["link","Router reference","packages/router/README.md"],["link","Server reference","packages/server/README.md"]]},
{slug:"rendering",title:"SSR, SSG and hydration",group:"Web & server",description:"Generate HTML, static pages and request-independent regeneration.",blocks:[
["code",'import { renderToString, element, text } from "@rivunex/runtime-server";\nconst html = renderToString(() => element("h1", {}, [text("Hello")]), {});'],
["p","Static generation accepts explicit pages and metadata, generates sitemap and robots files, and writes to a new output directory. Incremental regeneration is designed for public, request-independent pages."],
["p","Strict hydration attaches to matching trusted server markup. It supports conditional and keyed list boundaries and explicit islands; event replay and automatic mismatch recovery are not implemented."],["link","Static generation reference","packages/ssg/README.md"],["link","Hydration reference","packages/hydration/README.md"]]},
{slug:"native",title:"Native mobile",group:"Beyond the browser",description:"Experimental UIKit and Android Views rendering hosts.",blocks:[
["code",'import { createNativeUI } from "@rivunex/native/ui";\nconst ui = createNativeUI<number>();\nconst screen = ui.Stack({ children: [\n  ui.Text({ value: "Hello mobile" }),\n  ui.Button({ label: "Continue", onPress: () => {} })\n] });'],
["p","The iOS host uses Swift/UIKit/JavaScriptCore; Android uses Kotlin/Android Views/Rhino. Both are experimental source implementations, not verified production SDKs. Native SDK compilation, emulator execution, app packaging and OS-level device integrations remain pending."],["link","Native reference","packages/native/README.md"],["link","iOS integration","native/ios/README.md"],["link","Android integration","native/android/README.md"]]},
{slug:"ai",title:"AI SDK, agents and MCP",group:"Beyond the browser",description:"Optional AI integrations and machine-readable application analysis.",blocks:[
["p","The provider-neutral AI SDK supports text generation, custom streams, validated structured JSON and reactive request state. The server adapter uses trusted HTTPS endpoints; credentials stay on the server."],
["p","Agent tools require explicit authorization and default to approval. The MCP client uses a caller-supplied transport and bounded tool discovery. Neither is a sandbox; applications own authentication, transport limits and tool policy."],
["code",'import { analyzeModule } from "@rivunex/compiler/analysis";\nconst manifest = analyzeModule("const App=()=> <main>Hello</main>");'],
["p","Compiler analysis is syntactic, not a complete semantic dependency graph. Review metadata before sharing with external AI services."],["link","AI SDK reference","packages/ai/README.md"],["link","Agents reference","packages/agents/README.md"],["link","MCP reference","packages/mcp/README.md"]]},
{slug:"offline",title:"Offline synchronization",group:"Beyond the browser",description:"Persist queued mutations and recover from retries and conflicts.",blocks:[
["p","The offline package offers a single-owner durable FIFO queue, memory and IndexedDB storage adapters, reactive status and explicit conflict resolution. Server-side durable idempotency is required because delivery can repeat."],
["p","Cross-tab locking, encrypted storage, automatic background synchronization and native OS storage adapters remain pending. Browser IndexedDB integration has not been verified."],["link","Offline reference","packages/offline/README.md"]]},
{slug:"accessibility",title:"Accessibility",group:"Quality & release",description:"Semantic UI controls and preliminary accessibility audits.",blocks:[
["code",'import { auditDOM, assertAccessibility, contrast } from "@rivunex/a11y";\nconst report = auditDOM(document);\nassertAccessibility(report);\nconsole.log(contrast("#174eb6", "#ffffff"));'],
["p","The optional audit package checks selected DOM and TSX patterns. It is not a full accessibility engine or WCAG certification. Use real-browser, keyboard and assistive-technology testing alongside automated checks."],["link","Accessibility reference","packages/a11y/README.md"]]},
{slug:"performance",title:"Performance",group:"Quality & release",description:"Reproducible workloads and transparent measurement limitations.",blocks:[
["code","npm run benchmark -- --output baseline.json"],
["p","The benchmark suite measures ten correctness-checked workloads, sample statistics, approximate heap deltas and counter bundle compression sizes. DOM tests use jsdom rather than a real browser. No competitive performance ranking or native device performance claim is supported."],["link","Benchmark methodology","benchmarks/README.md"]]},
{slug:"security",title:"Security and releases",group:"Quality & release",description:"Release gates, threat modeling and developer-preview status.",blocks:[
["p","The proposed initial preview is 0.1.0-alpha.1; packages remain private and unpublished. Packaging validation does not authorize publication."],
["code","npm run security:readiness\nnpm run release:plan"],
["p","Dependency lockfile, action pinning, registry ownership, clean consumer installations, provenance and native SDK verification remain release prerequisites."],["link","Threat model","docs/threat-model.md"],["link","Release security checklist","docs/release-security-checklist.md"],["link","npm release plan","docs/npm-release-plan.md"]]},
{slug:"packages",title:"Package reference",group:"Reference",description:"Explore the 25 development workspaces.",blocks:[]},
{slug:"contributing",title:"Contributing",group:"Reference",description:"Help build Rivunex and review development changes.",blocks:[
["code","npm run typecheck\nnpm test\nnpm run build"],
["p","Keep changes focused, add regression tests, update documentation and disclose material AI assistance. Security reports should use private vulnerability reporting when available."],["link","Contributor guide","CONTRIBUTING.md"],["link","Security policy","SECURITY.md"],["link","Changelog","CHANGELOG.md"]]}
];
