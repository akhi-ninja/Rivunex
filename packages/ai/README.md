# @rivunex/ai

Optional AI SDK for [Rivunex web 1.0](https://rivunex.vercel.app/docs/releases/). Each chat tracks its messages, status and token usage with signals. Your server chooses a provider and keeps the credentials.

## Install in a Rivunex app

This README describes the **1.2.0 release candidate**. Until npm verification succeeds, the published version is 1.1.0. After verified publication, install:

```sh
npm install @rivunex/ai@1.2.0
```

The package pulls in `@rivunex/core@1.0.0`. Import the chat controller from `@rivunex/ai` and keep `@rivunex/ai/server` on the server. The provider adapters are experimental. See the [interactive guide](https://rivunex.vercel.app/docs/ai/) and [complete chatbot example](https://github.com/akhi-ninja/Rivunex/tree/main/examples/ai-chat).

## Start a chat

To run the source example, use `npm ci --ignore-scripts`, `npm run build` and `npm run dev:ai` from the Rivunex repository root. Open http://127.0.0.1:4317/ for a conversation with sample replies.

Create a separate controller for each mounted chat. The endpoint accepts a root-relative, same-origin path. Use this inside a component with the Rivunex Vite plugin enabled.

```tsx
import { onDispose } from "@rivunex/core";
import { createChat } from "@rivunex/ai";

function Chat() {
  const chat = createChat({ endpoint: "/api/chat", maxTurns: 10, maxInputChars: 32_000 });
  onDispose(chat.dispose);
  return (
    <section>
      <p>{chat.response()}</p>
      <p role="status">{chat.error() ?? chat.status()}</p>
      <button type="button" onClick={() => chat.send("Explain signals")}>Ask</button>
      <button type="button" onClick={chat.cancel}>Stop</button>
    </section>
  );
}
```

- `await chat.send(text)` returns `"complete"`, `"error"` or `"cancelled"` for that particular turn, even if a new send has started. A new valid question cancels the active one. Empty or oversized questions and sends after disposal reject before starting a request.
- `messages()` includes the active question and any partial text. Each request includes the newest completed pairs that fit alongside the new question. The default window is 10 turns including the new question. The maximum is 50.
- `maxInputChars` limits the combined message content in UTF-16 code units. It defaults to 100,000. Set it to fit your server budget after reserving space for server instructions. HTTP requests also respect the 128 KiB JSON limit after escaping and UTF-8 encoding. The server enforces its own limits independently.
- `response()`, `status()`, `error()` and `usage()` are reactive getters. Status is idle, running, complete, cancelled or error. Usage depends on the provider.
- `cancel()` leaves the partial reply visible. `clear()` cancels and erases local history. `dispose()` ends the controller's lifetime. None of these operations can retract data already sent to a service.
- For an in-process fixture, pass `{ client: createAI({ model, provider }) }` in place of the endpoint. Use only browser-safe providers in a client bundle.

## Serve POST /api/chat

Use a Fetch-compatible server route. The example assumes that your application supplies `allowChat` to authenticate the request, check the origin and enforce a per-user quota. Returning false or throwing denies access.

```ts
import { createAI } from "@rivunex/ai";
import { createChatHandler, openAIProvider } from "@rivunex/ai/server";
import { allowChat } from "./access.server.js";

const ai = createAI({
  model: process.env.RIVUNEX_MODEL!,
  provider: openAIProvider({ apiKey: process.env.OPENAI_API_KEY! }),
  maxInputChars: 32_768,
  maxOutputChars: 16_384
});

export const POST = createChatHandler({
  ai,
  authorize: allowChat,
  system: "Help developers learn Rivunex.",
  maxOutputTokens: 512,
  timeoutMs: 30_000
});
```

The route accepts a JSON object with only `messages`. Each entry has a role and string content. Roles alternate between user and assistant, starting and ending with user. The server owns system instructions, the model, endpoint and credentials. Client history can be fabricated. Never authorize an action based on a message.

The handler limits JSON bodies to 128 KiB and 99 messages. It streams text deltas and one finish or error record over server-sent events. The default generation request is 1,024 output tokens with a 60-second abort signal. The authorization callback must set its own deadlines. Disconnects and aborts depend on the host and provider honoring cancellation. Disable proxy buffering for streaming and avoid logging prompts and responses by default.

## Server providers

Import providers from `@rivunex/ai/server`. Select the model separately in `createAI`. The streaming adapters use Fetch, disallow redirects and limit incoming data to 2 MiB by default. Override `maxResponseBytes` for your workload.

| Factory | Endpoint or protocol | Configuration |
| --- | --- | --- |
| `openAIProvider` | [Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create) | Server API key |
| `anthropicProvider` | [Messages streaming](https://platform.claude.com/docs/en/build-with-claude/streaming) | Server API key |
| `geminiProvider` | [streamGenerateContent](https://ai.google.dev/api/generate-content) | Server API key and a bare model ID |
| `localProvider` | [OpenAI-compatible local server](https://docs.ollama.com/api/openai-compatibility) | Optional loopback endpoint, no key |
| `chatCompletionsProvider` | Existing buffered Chat Completions adapter | Trusted HTTPS endpoint and key |

The new adapters implement `generate` by collecting the text stream. Choose a model with text streaming support. Anthropic and Gemini accept one optional leading system message. Individual adapters do not automatically fall back or retry; they do not execute tools or handle multimodal inputs. The adapters are tested with protocol fixtures. Check the live model, service policy and billing settings before enabling it.

## Model routing and diagnostics (1.2.0 candidate)

The server-only `createModelRouter` returns the same `AIClient` as `createAI`, so existing chat handlers, reactive controllers and structured-output parsers can use it without UI changes. These APIs are included in the 1.2.0 candidate, not in 1.1.0.

```ts
import {
  createModelRouter, openAIProvider, anthropicProvider, createChatHandler
} from "@rivunex/ai/server";
import { allowChat } from "./access.server.js";

const ai = createModelRouter({
  routes: [
    { name: "fast", model: process.env.FAST_MODEL!,
      provider: openAIProvider({ apiKey: process.env.OPENAI_API_KEY! }) },
    { name: "deep", model: process.env.DEEP_MODEL!,
      provider: anthropicProvider({ apiKey: process.env.ANTHROPIC_API_KEY! }) }
  ],
  select: ({ inputChars }) => inputChars > 8_000 ? "deep" : "fast",
  fallbackOnUnavailable: true,
  maxInputChars: 32_768,
  maxOutputChars: 16_384,
  onAttempt: event => console.info(event)
});

export const POST = createChatHandler({
  ai, authorize: allowChat, maxOutputTokens: 512
});
```

- Register up to 16 unique named routes in trusted server configuration. By default the first route is selected; an optional synchronous policy receives message count, input character count and requested output token limit (not prompts).
- Fallback is disabled by default. If enabled, the selected route is attempted first, then each remaining configured route in registration order at most once. It requires an explicit `AIUnavailableError`: built-in HTTP adapters classify HTTP 408, 429, 500, 502, 503 and 504 as availability failures. A custom provider can throw this class when it can reliably classify availability. Unknown errors, authentication and other HTTP errors, policy refusals, invalid responses, output limits and cancelled requests do not trigger fallback.
- Streaming never switches routes after emitting any delta; incomplete or malformed streams fail without splicing model responses. A finish event is delivered only after the selected stream ends correctly.
- The observer receives frozen, request-local attempt metadata: request ID (unique within the router instance), ordinal, mode, route name, configured model, outcome, elapsed milliseconds, and optional provider-reported usage or sanitized error code. Prompts, outputs, URLs and credentials are not included. Synchronous observer errors are ignored. Closing a stream before its finish is classified as cancelled. Use a separate store for persistent traces.
- Enabling fallback permits the same request to be transmitted to multiple providers. Register only providers authorized for the data; handle privacy, billing, quotas and retention at the application boundary. A failed attempt may incur charges, and reported usage is not a hard spending cap. There is no automatic same-route retry, cost estimation, provider health polling or background telemetry. Cancellation depends on cooperative providers.
- Keep the router and provider configuration on the server; use the existing Vite runtime boundary plugin. The same authorization requirement applies to the chat handler.

## Validate a structured response

On the server, reuse the configured AI client. A parser must validate the JSON and return only the fields you need.

```ts
const { data } = await ai.structured({
  messages: [{ role: "user", content: 'Return just JSON with a string field "title".' }]
}, value => {
  if (!value || typeof value !== "object" || !("title" in value)
      || typeof value.title !== "string" || value.title.length > 100) {
    throw new Error("Invalid title");
  }
  return { title: value.title };
});
```

This parses generated text locally. It does not request a provider-native schema. Treat the result as untrusted even after validation. Render model output as text and never execute it.

## Generative UI (1.2.0 candidate)

AI can choose approved application components and populate their typed properties, without emitting executable UI code. The additive API is included in the 1.2.0 candidate, not in 1.1.0. It adds no UI renderer, model provider or third-party dependency to the AI package.

```ts
import { createAIUIRegistry, defineAIComponent } from "@rivunex/ai";
import { element, text, fragment, type DOMMount } from "@rivunex/runtime-dom";

const metric = defineAIComponent({
  name: "metric",
  description: "A short metric label and a numeric value.",
  example: { label: "Revenue", value: 42000 },
  parse(props) {
    if (Object.keys(props).length !== 2 ||
        typeof props.label !== "string" || props.label.length > 80 ||
        typeof props.value !== "number" || props.value < 0) {
      throw new Error("Invalid metric");
    }
    return { label: props.label, value: props.value };
  },
  render: props => element("article", {}, [
    element("h2", {}, [text(props.label)]),
    element("p", {}, [text(props.value)])
  ])
});

const registry = createAIUIRegistry<DOMMount>({ components: [metric] });

// Validate again on the client, even if the server already validated the result.
const document = registry.parseJSON('{"version":1,"blocks":[{"component":"metric","props":{"label":"Revenue","value":42000}}]}');
const view = fragment(registry.render(document));
// Mount the view using the normal Rivunex DOM lifecycle.
```

A registry accepts up to 32 unique names with descriptions and valid JSON property examples. The version-1 document has exactly `version` and `blocks`; each block has exactly `component` and `props`. Unknown components or invalid properties reject the entire document before any renderer is called. Properties are immutable snapshots of bounded JSON data, with nested accessors, cycles, nonplain objects and prototype-mutation keys rejected. Defaults are 32,768 serialized UTF-16 characters, 16 blocks, 12 levels of nesting and 2,048 JSON nodes. Configure stricter bounds for your use case.

```ts
import { generateAIUI, createAIUIState } from "@rivunex/ai";

// On the authenticated server, reuse its model client and a registry with the
// same pure property validators. No renderer runs during generation.
const { document, usage } = await generateAIUI(ai, serverRegistry, {
  messages: [{ role: "user", content: "Show a revenue dashboard." }],
  maxOutputTokens: 512
});

// In a component with a browser-safe or server-backed AIClient:
const ui = createAIUIState(client, registry);
await ui.run({ messages: [{ role: "user", content: "Build a dashboard." }] });
// Reactive getters: ui.document(), ui.status(), ui.error(), ui.usage().
// Cancel, reset and dispose are supported; only valid complete documents commit.
```

`generateAIUI` appends the registry catalog to a single initial system message and validates the entire generated JSON result. It works with the existing model router. This is buffered structured output, not incremental UI streaming or a provider-native response schema. The catalog examples guide the model; the trusted application parser enforces property types and allowed fields. Parser and renderer functions are synchronous and must be pure view/validation factories; parse can run more than once (for example, on server and browser). Never trust generated text as executable code, insert it as raw HTML, or use unchecked values for CSS, URLs, actions or permissions. A registry is not a sandbox for developer-written renderers. It does not establish factual correctness or authorization of the model's claims. Your application is responsible for authenticated endpoints, filtering data, quotas, timeouts and permissions. No model-triggered actions are enabled by this API.

Try the [offline dashboard example](../../examples/ai-ui/) locally with `npm run build && npm run dev:ai-ui`. It demonstrates metric cards, charts, insight panels, JSON inspection, cancellation and reactive replacement using fixture responses (no model account required).

## Lower-level APIs

`createAI` accepts a custom provider implementing `generate` and optionally `stream`. Without a stream implementation, the client emits one buffered delta. A stream must end with a finish event. The client checks input and output character limits. The requested output token limit is forwarded to the provider. Reported usage cannot enforce a billing cap.

`createAIState` from `@rivunex/ai/reactive` exposes text, status, error and usage signals for the current request. Use `runWithResult(input)` to await a specific outcome. The existing `run(input)` still resolves to void. It supports cancellation, reset and disposal. Supply a cooperative provider and use safe public messages for custom AIError instances. Enable the [Vite boundary plugin](https://github.com/akhi-ninja/Rivunex/blob/main/packages/vite/README.md#explicit-runtime-boundary-plugin) to detect server-only imports in browser code.


## Server agents and workflows (1.2.0 candidate)

The candidate includes `createAgent`, `defineTool`, `aiPlanner`, `createWorkflow` and `createAgentContextLoader` from `@rivunex/ai/server`. No separate npm agent package is required. The repository's private `@rivunex/agents` entry remains a compatibility facade for existing workspace users.

```ts
import { createAgent, createWorkflow, aiPlanner } from "@rivunex/ai/server";

// ai is a configured server-side AIClient.
const research = createAgent({ plan: aiPlanner(ai), maxSteps: 4 });
const review = createAgent({ plan: aiPlanner(ai), maxSteps: 4 });
const workflow = createWorkflow({
  nodes: [
    { name: "research", agent: research },
    { name: "review", agent: review, dependsOn: ["research"],
      task: ({ dependencies }) => "Review: " + dependencies[0].text }
  ]
});
const result = await workflow.run("Summarize the approved policy");
```

Workflows are sequential fixed DAGs. Trusted task mappers see only explicitly declared predecessor summaries. Applications are responsible for scoped inputs, tool authorization and approvals, and safe public response projection. Aggregate reported tokens are not a hard billing cap. See the [agent API reference](https://github.com/akhi-ninja/Rivunex/tree/main/packages/agents).

## Reactive agent runs (1.2.0 candidate)

`createAgentRunState` from `@rivunex/ai/reactive` connects a component to an application-owned agent transport. It supports both a single agent and a multi-agent workflow; the browser never imports the server-only agent package.

```ts
import { createAgentRunState } from "@rivunex/ai/reactive";
import { onDispose } from "@rivunex/core";

// Inside a component. Implement the transport and schema parser in your app.
const agent = createAgentRunState({
  run: (task, { signal, report }) => requestAgent(task, { signal, report }),
  parse: parsePublicAgentResult
});
onDispose(agent.dispose);
await agent.run("Review weekly revenue");
// agent.status(), agent.progress(), agent.result(), agent.error()
```

Your transport must call an authenticated, authorized server route, propagate cancellation where possible, and report public node status metadata as it arrives. The required synchronous parser validates and projects the public response before it commits to the reactive result. Only a validated complete response commits; errors use a generic message. Progress retains up to 128 events with a bounded identifier and a running/complete/error/cancelled status, discarding extra fields. As with other Rivunex reactive controllers, a newer run invalidates earlier completions, cancellation and reset ignore late progress, and disposal ends the controller lifetime. Never use model-produced content as executable instructions. The application is responsible for data minimization, server-side permissions, response limits and safe rendering; cancellation cannot undo server-side actions. No automatic transport or credentials are bundled. See the [agent workflow guide](../agents/README.md) and [offline example](../../examples/agent-workflow/). These APIs are included in the 1.2.0 candidate, not in 1.1.0.


## AI DevTools and execution tracing (1.2.0 candidate)

Opt in to `createAITraceStore` for local reactive diagnostics. Pass it as a `trace` option on a request, or configure a trusted default on `createAI`, `createModelRouter` or `createChat`. Native tracing covers generate, structured parsing and streaming, and connects each router attempt to its logical model call.

```ts
import { createAITraceStore } from "@rivunex/ai";
import { createModelRouter } from "@rivunex/ai/server";

const trace = createAITraceStore({ capacity: 256 });
const ai = createModelRouter({ routes: configuredRoutes, trace });
await ai.generate({
  messages: [{ role: "user", content: "Review weekly revenue" }]
});
console.table(trace.entries()); // bounded metadata, not generated text
console.log(trace.summary());  // retained-span metrics
trace.clear();                 // invalidates outstanding span handles
```

A scope can create children explicitly with `trace.start(kind, name)` and `span.start(kind, name)`. Use only static application-owned identifiers, never usernames, account IDs, requests, prompts or model-generated labels. Each span has a local numeric ID, optional parent ID, kind, name, relative start/duration, outcome and allowlisted numeric metrics. The store rejects invalid names, strips arbitrary metrics, ignores duplicate finish and prevents cleared or evicted entries from reappearing. It retains at most 256 spans by default (configurable 1–2,048), and the dropped counter records evictions. Store getters are reactive; there is no automatic logging, persistence, network exporter or global tracing.

Summary values describe the **retained window**, not lifetime totals. Reported input/output tokens are summed only from logical model spans, excluding duplicate route and agent totals. Missing or partial provider usage, early stream closure and evictions can make totals incomplete; they are not a hard quota, billing estimate or proof of cost. Routing attempts may be unavailable without any actual fallback. Tool spans include denied/failed attempts, not only executed tools. Durations include time spent waiting for provider/consumer completion.

The same context flows into `createWorkflow` and `createAgent` on the server, including planner and tool spans. A `createChat` trace captures the local SDK request, not the internal server's history; server and browser traces are separate unless the application deliberately correlates sanitized metadata. Custom providers must serialize only required provider fields, never the trace context. No server-only agent imports or credentials belong in the browser.

Use isolated stores per authorized scope and share only approved metadata through authenticated, authorized transport. Names and timing can themselves be sensitive. Trace callbacks are diagnostic, not authorization or access policy. No prompts, raw errors, completions, tool inputs/outputs, endpoint URLs, model configuration or credentials are automatically recorded. This is a local, in-memory source preview, not a hosted monitoring service or formal OpenTelemetry exporter.

Try the [offline execution inspector](../../examples/ai-devtools/) with `npm run build && npm run dev:ai-devtools`. Run a successful, failing or cancelled local workflow and filter the bounded timeline. Real server-agent spans are demonstrated by the [agent workflow example](../../examples/agent-workflow/).


## Knowledge retrieval and RAG (1.2.0 candidate, server only)

Keep application knowledge, tenant access checks and provider credentials on the server. Build a small, immutable local index from text that the current user is authorized to see:

```ts
import { createAITraceStore } from "@rivunex/ai";
import { createKnowledgeIndex, createRAG } from "@rivunex/ai/server";

const knowledge = createKnowledgeIndex({
  documents: [
    { id: "returns", title: "Returns policy", text: approvedReturnsPolicy },
    { id: "shipping", title: "Shipping policy", text: approvedShippingPolicy }
  ],
  chunkChars: 1600,
  overlapChars: 160
});
const trace = createAITraceStore();
const rag = createRAG({ client: ai, retriever: knowledge, trace });
const result = await rag.run("What is the returns policy?", {
  signal: request.signal
});
// result.answer, result.citations (source IDs), result.sources (source metadata)
```

`createKnowledgeIndex` chunks UTF-16 text with configurable overlap and ranks matching chunks using basic Unicode lexical tokenization and BM25-style scoring. It is a lightweight local index, not a semantic embedding model, document parser, or distributed database. Limits: up to 256 documents, 200,000 characters per document, 1,000,000 corpus characters, 2,048 nonempty chunks, 128–8,000 characters per chunk, overlap no more than half the chunk size. IDs are unique, and matching titles contribute to relevance. Search is bounded and deterministic, but does not understand synonyms, complex segmentation or meaning. Ingest validated PageSignal extraction output or other application-owned text only after authorization and data review.

For a vector database, implement the async `KnowledgeRetriever` interface:

```ts
import type { KnowledgeRetriever } from "@rivunex/ai/server";

const retriever: KnowledgeRetriever = {
  async retrieve(query, { limit = 5, signal } = {}) {
    // Application-owned retrieval service, constrained to the authorized tenant.
    return authorizedSearch(query, { limit, signal });
  }
};
```

Return at most the requested limit (1–20) of unique records with `id`, `documentId`, `title`, `text` and finite `score`. IDs are bounded identifiers, titles max 256 and text max 8,000 UTF-16 characters. The helper `retrieveKnowledge` validates and freezes a public projection, rejects malformed responses and duplicate IDs, and includes only records fitting a serialized JSON context limit (12,000 characters by default, configurable 256–64,000). Query length is max 4,096 characters. Oversized records may be omitted; no usable hits produce a deterministic no-source answer without calling the model. Custom retrievers must do their own relevance ranking, authorization, timeouts, embedding costs, and cancellation.

`createRAG` supplies the records as untrusted JSON in a user message, not system instructions. The existing structured-output client validates an answer plus unique citations that must belong to the actual included source IDs. Source metadata identifies available evidence; citation membership does **not** prove the answer is accurate, supported, or safe, and the model can return no citations when evidence is insufficient. Never grant tool permissions from retrieved text. Use application-level source access checks before returning results; do not expose a shared cross-tenant corpus. Prompt instructions alone do not prevent prompt injection. No provider access is added by default.

## Scoped persistent-memory API (1.2.0 candidate, server only)

Memory is application-owned, explicit and scoped. It is not an automatic transcript, model training, or model-controlled long-term storage.

```ts
import { createAgentMemory, createInMemoryMemoryStorage } from "@rivunex/ai/server";

const storage = createInMemoryMemoryStorage(); // process-local development adapter
const memory = createAgentMemory({
  storage,
  scope: authorizedConversationKey, // derive from authenticated server state
  maxEntries: 32,
  maxEntryChars: 2000,
  maxTotalChars: 16000
});
await memory.remember("report-format", "Prefer monthly sales reports.");
const recalled = await memory.recall("sales report");
await memory.forget("report-format");
// memory.list(), memory.clear()
```

To persist memory across process restarts, supply a durable adapter conforming to `MemoryStorage`. The storage contract is `read(scope, signal?)` returning a snapshot `{ version, entries: [{ id, text }] }` (null/undefined for absent scope), and `compareAndSwap(scope, expectedVersion, next, signal?)` returning true only when the expected version atomically matches and the next snapshot is committed. Absent scope has version 0; every mutation increments the version. Implement the compare-and-swap with a database transaction or conditional write; a read followed by an unconditional write is **not** sufficient. The framework validates stored data, retries version conflicts a bounded number of times (4 retries by default, max 8), rejects malformed snapshots and isolates controllers by application-owned scope.

The reference in-memory adapter is bounded (128 scopes by default, max 1,024), but **not durable**. It fails closed when scope capacity is exhausted. Individual memory controllers allow up to 128 records, 16,000 characters per record and 128,000 serialized characters total. Defaults are 32, 2,000 and 16,000. Remembering the same ID replaces the entry and moves it to the newest position; old entries are evicted when capacity is exceeded. Recall uses lexical matching and recency for ties, returns up to 20 bounded entries, and does not return irrelevant entries merely because they are recent. Reads, recall and agent context do not write memory. Cancellation can prevent later work, not undo a committed write. Clear writes an empty versioned snapshot to prevent stale updates; it is not certified physical deletion from database backups or logs.

Derive scopes on the server from authenticated tenant/user/conversation identity; do not accept raw scope keys or memory writes from model output or untrusted clients. Implement authorization, consent, retention, encryption, backup deletion and audit policy in your application/storage service. Records and source text may be sensitive; store only permitted information. Model calls may transmit selected records to the configured provider. The trace store records operation names and bounded item counts without scope IDs, source text or memories.

The [offline knowledge and memory demo](../../examples/knowledge-memory/) reopens a file-backed adapter and runs RAG and a context-aware agent. Run `npm run build && node examples/knowledge-memory/demo.mjs`. The file adapter is a single-process sample with atomic replacement and a process-local lock, not a production multi-worker database implementation. The built-in lexical retrieval, storage contract, RAG and agent context APIs are included in the 1.2.0 candidate.


## AI guardrails and governance (1.2.0 candidate, server only)

Wrap a configured AI client or model router with application-owned rules. There are no automatic safety model calls or network-bound moderation services.

```ts
import { createAITraceStore } from "@rivunex/ai";
import {
  createAIPolicy, createGuardedAI, createAIAuditLog,
  denyInputLiterals, denyOutputLiterals, allowTools
} from "@rivunex/ai/server";

const trace = createAITraceStore();
const audit = createAIAuditLog({ capacity: 256 });
const policy = createAIPolicy({
  name: "application_policy",
  inputRules: [denyInputLiterals("injection_heuristic", ["ignore prior rules"])],
  outputRules: [denyOutputLiterals("restricted_marker", ["PRIVATE_MARKER"])],
  toolRules: [allowTools("read_only", ["read_report"])],
  audit,
  auditMode: "required",
  trace
});
const guarded = createGuardedAI({
  client: ai, // a trusted createAI or createModelRouter instance
  policy, trace, maxRequestedOutputTokens: 512
});
const result = await guarded.generate({ messages, signal: request.signal });
```

The wrapper checks a bounded immutable snapshot of the exact messages before passing it to the provider. It checks the complete generated text before returning it or parsing structured JSON. **Guarded streams buffer all output** (including chunk boundaries) and emit one checked text delta followed by the finish event only after the output policy and required audit succeed. This intentionally adds latency and does not provide token-by-token delivery. It is bounded by input/output UTF-16 characters (100,000 each by default, max 1,000,000), message count (1,000), and stream event count (10,000 default, max 100,000). The optional requested output token limit is forwarded to the provider and refuses larger requests, not a hard billing or usage cap. Unknown provider finish-reason values are omitted. Output rejection cannot undo token consumption or a provider-side effect.

Rules run sequentially. A trusted rule is `{ name, check(context) }` returning exactly true to allow or false to deny; a thrown exception or invalid non-boolean result fails closed. Input, output and tool stages have distinct typed contexts. Names must be static application identifiers. Input rules receive message snapshots; output rules receive text and validated usage; central tool rules receive only the registered tool name and step. A policy denial produces a generic `AIPolicyError` (reason: denied, rule-error or audit-error); use the authorized audit sink to inspect which rule denied. Custom synchronous or async rules can implement application-specific content policies, output schema predicates, role checks or a trusted moderation service. They must honor cancellation and application timeouts; the framework cannot forcibly interrupt noncooperative callbacks.

The optional literal rules perform NFKC-normalized, case-insensitive substring checks. Input rules scan non-system messages; trusted system instructions must never contain untrusted data. These are deterministic **heuristics**, not comprehensive prompt-injection detection, privacy filtering or content moderation. A hostile prompt, retrieved passage, encoded string or model response can evade a literal check. Use defense in depth: scoped retrieval and memory, trusted system prompts, schema validation, safe output rendering, least-privilege tools and human approval for sensitive actions. Apply guardrails to every relevant AI client, including RAG and agent planners; merely creating a policy does not protect unwrapped clients.

### Metadata-only policy audit

Pass an application-owned `AIAuditSink` with a sync or async `record(event)` method. With a configured sink, required audit is the default. A failed required write blocks the corresponding input, output or tool boundary. Best-effort mode explicitly tolerates sink failures but cannot turn a rule denial into permission. Explicit required mode without a sink is rejected.

Audit entries contain static policy/rule identifiers, a policy-instance-local operation ID, operation/stage, allow/deny/error/cancelled decision, and static tool name/step for tool checks. No prompt, response, credentials, raw error text or tool arguments are recorded automatically. Input and output checks from one guarded operation share an ID. Audit entries describe **policy decisions**, not overall provider completion, parser validation, tool execution or delivery. A later authorization, parse error, transport error or cancellation may still stop the operation. Invalid request limits can fail before a rule is invoked. The trace store records guardrail spans and outcome metadata separately.

The reference `createAIAuditLog` is bounded process-local metadata (256 records default, max 4,096), exposes immutable snapshots and eviction count, and supports explicit clear. It is not a durable, centralized, signed or tamper-evident log. For production, implement an authenticated durable sink with application-owned correlation IDs, access controls, retention/deletion and, if required, append-only/tamper-evident storage. IDs local to one policy or log are not global request IDs. Do not use user data or secrets as names. An application must decide whether an audit outage should stop a request and handle operational recovery; no compliance certification is claimed.

## AI evaluation and regression gates (1.2.0 candidate, server only)

```ts
import { runAIEvaluations, exactMatch } from "@rivunex/ai/server";

const report = await runAIEvaluations({
  cases: [
    { name: "known_answer", input: "What is the sample policy?",
      expected: "Returns accepted within 30 days.", required: true }
  ],
  checks: [exactMatch()],
  run: async (input, { signal, trace }) => {
    const result = await guarded.generate({
      messages: [{ role: "user", content: input }], signal, trace
    });
    return result.text;
  },
  minPassRate: 1,
  trace
});
if (!report.gatePassed) throw new Error("AI regression gate failed");
```

A suite validates all case and check names before execution, supports up to 128 cases and 16 checks per case, executes sequentially and has bounded fixture/output sizes. Built-in exact-match, nonempty expected-substring, and JSON-predicate checks are deterministic. Define custom trusted checks for domain-specific correctness; an application can explicitly implement a model judge in a check, but Rivunex does not create one or make paid calls automatically. Check failures count toward a configurable minimum pass rate; required fixtures, runner/check errors, cancellation and skipped cases always fail the release gate. A runner exception is an error, not a successful safety test: explicitly map expected typed policy denials to an application-owned fixture outcome when testing refusals. Cancellation stops scheduling more tests; in-flight work is cooperative.

Reports and evaluation traces retain only names, status, durations, counts and gate results; no raw test prompt, expected answer, generated text or diagnostic exception is retained. Use static fixture names without user identity or sensitive data. Exact-match and JSON checks do not establish factual truth, fairness or safety; representative fixtures, human review and deployment-specific checks remain necessary. Real model calls through your runner/checks cost tokens, may vary across runs and need application-owned spending controls.

Run the [offline governance example](../../examples/ai-governance/) with `npm run build && node examples/ai-governance/demo.mjs`. It runs a scripted three-case regression gate, proves denied stream content emits zero events, blocks a tool through central governance and prints metadata-only audit decisions.
