# Rivunex AI 1.2.0

**Status:** published to npm on December 28, 2026. The public latest tag, reviewed archive integrity, signed workflow provenance and isolated TypeScript consumer smoke tests were verified locally using the repository release scripts against the original main CI candidate. Created by Akhil Gopinath; MYC.dev is Rivunex's Platinum sponsor.

## Scope and installation

Only `@rivunex/ai@1.2.0` was released. Its sole direct runtime dependency remains `@rivunex/core@1.0.0`. The published web core, native and other private workspaces are not part of this release. Existing 1.1 imports remain supported. Install the published version:

```sh
npm install @rivunex/ai@1.2.0
```

[View @rivunex/ai 1.2.0 on npm](https://www.npmjs.com/package/@rivunex/ai/v/1.2.0). Do not install a separate agent package.

## What's included

| Area | API |
| --- | --- |
| Model routing | `createModelRouter`, opt-in pre-output availability fallback |
| Generative UI | `defineAIComponent`, `createAIUIRegistry`, `generateAIUI`, `createAIUIState` |
| Agents and workflows | `createAgent`, `defineTool`, `aiPlanner`, `createWorkflow`, `createAgentRunState` |
| Tracing | `createAITraceStore`, metadata-only spans and offline DevTools example |
| RAG and scoped memory | `createKnowledgeIndex`, `createRAG`, `createAgentMemory`, `createAgentContextLoader` |
| Governance and evaluations | `createAIPolicy`, `createGuardedAI`, `createAIAuditLog`, `runAIEvaluations` |

Client-safe APIs use `@rivunex/ai` and `@rivunex/ai/reactive`. Provider credentials, agents, workflow orchestration, knowledge retrieval, memory and governance stay on the server via `@rivunex/ai/server`. The private agent workspace re-exports those same implementations for source compatibility. MCP and native packages are not included.

See the [AI reference](../../packages/ai/README.md), [agent reference](../../packages/agents/README.md), and [official website](https://www.rivunex.org/).

## Operational boundaries

Provider adapters remain experimental. Failover is opt-in and occurs only before any streaming output. Generative UI renders only validated application-owned components. Workflows use a fixed sequential dependency graph, explicit task mapping and authorized tools. Retrieval is lexical by default; validated citation membership is not proof of correctness. Production memory requires a scope-aware atomic storage adapter. Audit requires a durable authorized sink for production, and token counts are not a billing cap. Evaluation fixtures are deterministic, not live-model quality measurements.

## Release verification

- [Reviewed main CI candidate](https://github.com/akhi-ninja/Rivunex/actions/runs/52342791465), commit `1c8da1ce95cf84dadf40bcd39e1d78a52bcf6064`.
- [Protected npm staging](https://github.com/akhi-ninja/Rivunex/actions/runs/52345369675), followed by maintainer approval on npm.
- The reviewed plan SHA-256 is `86fffc837fc916f0ba67663d859b42d206f247c347d219c64f9102bcf11ce3c1`. The original archive matches the published package; the npm signature/provenance and full isolated consumer checks passed locally. The separate GitHub Actions verification run may also be dispatched for a permanent CI record.
- The staging gate deferred only the unassigned iOS runner. No native packages were published and this is not a claim that iOS passed.

## Maintainer release procedure (for reference)

1. Merge the reviewed release PR. Wait for CI, Security, Browser integration, Comparative benchmarks and Native checks on the exact main SHA. If GitHub has not assigned an iOS runner and Android passed, the owner may explicitly opt into `allow_unassigned_ios` when staging this standalone AI candidate. This defaults to false. It requires exact main-run job evidence that iOS is queued or cancelled before runner assignment, with zero steps executed; an assigned runner, genuine failure, missing evidence or any failed Android/other check blocks staging. This does not mark iOS validated or change web/native release requirements. Keep the native test running or retry it independently.
2. Review the main CI summary and download the standalone AI candidate artifact. Record the main CI run ID, candidate SHA, plan SHA-256 and archive SHASUM. The candidate contains exactly one public package. CI tests it in an isolated TypeScript consumer using registry-hosted web core 1.0.0.
3. Dispatch the protected **Stage or verify @rivunex/ai 1.2.0** workflow on main with the reviewed run ID, commit and plan digest, selecting `stage ai 1.2.0`. Only use the iOS deferral above for a confirmed unassigned job; the staging log records that limitation. The preflight accepts only the pinned published 1.1.0 predecessor or blocks on unexpected registry state. Review the staged entry and integrity on npm before approving with the maintainer's 2FA. If interrupted use `resume staging ai 1.2.0` after reviewing the existing staging entry.
4. Run the same workflow with `verify ai 1.2.0` and the same candidate identifiers. It checks the public latest tag, integrity, npm provenance and complete isolated consumer smoke test without staging credentials.
5. Only after successful verification, update public install instructions and release notes to mark 1.2.0 published. Do not publish web core or unrelated packages.

Local checks (no registry writes):

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
npm run api:check
npm run test:ai
node --test scripts/ai-release.test.mjs scripts/web-registry.test.mjs scripts/web-provenance.test.mjs
npm run release:pack -- --ai-candidate /tmp/rivunex-ai-1.2
node scripts/test-ai-consumer.mjs /tmp/rivunex-ai-1.2/rivunex-ai-1.2.0.tgz
npm run docs:build
npm run docs:check
```
