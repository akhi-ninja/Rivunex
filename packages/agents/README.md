# @rivunex/agents

> **Private compatibility workspace.** The implementation is included in the @rivunex/ai 1.2.0 candidate via `@rivunex/ai/server`. The separate @rivunex/agents workspace is not part of this npm release. Existing workspace imports continue to work.

Optional experimental server-side, sequential agent orchestration built on @rivunex/ai. Register explicit tools with a typed parser, authorization callback and execution function. Approval defaults to required; explicitly set approvalRequired:false only for operations that do not need per-call consent. A trusted approval callback must verify the actual validated input and current user; never delegate approval to the model. Tool authorization always runs before approval. Each invocation has request-local observations and counters.

```ts
import {createAgent,defineTool,aiPlanner} from "@rivunex/ai/server";
const double=defineTool({
  name:"double",description:"Double a number",
  parse(input){if(typeof input!=="number"||!Number.isFinite(input))throw Error("Expected number");return input;},
  authorize:()=>true,approvalRequired:false,run:input=>input*2
});
const agent=createAgent({tools:[double],plan:aiPlanner(ai),maxSteps:5,maxToolCalls:2});
const result=await agent.run("Double 21");
```

The aiPlanner adapter requests and validates JSON decisions through the existing SDK. It is not provider-native function calling. The planner sees registered tool names/descriptions and prior JSON observations; custom planners can supply any trusted model adapter. Tools are sequential, allowlisted, validated, authorized and optionally approved before execution. No automatic retries. Observations and final output have character limits. JSON snapshots reject accessors, nonplain objects and cycles, and freeze copied values. The model is untrusted; prompt instructions do not guarantee resistance to injection. Do not send secrets or unnecessary private data in observations. Tools and parsers are trusted code; validators must not have side effects. Tool output size is checked after execution, so an oversized response cannot undo an operation. A cancellation signal prevents later work but cannot undo completed actions or force a noncooperative provider/tool to stop. maxReportedTokens checks provider-reported usage after each planning call; it is not a hard billing cap and a single call can exceed it. Missing usage fails closed when configured. Trace callbacks expose step and tool names only, not payloads. Returned observations may contain application data; do not blindly expose them to clients.

Enable Vite runtimeBoundaries to reject agent execution imports in browser graphs. This is a convention, not a sandbox. No automatic browser RPC, durable memory, parallel or dynamic workflows, native function calling, persisted approval UI, tool output schema validator beyond JSON, retries or distributed orchestration yet. No live model requests are made by tests.


## Multi-agent workflows (1.2.0 candidate)

Use `createWorkflow` to define a fixed directed acyclic graph of cooperating agents. Nodes may use different models, tools and approval policies. The entire graph is validated before any agent runs; dependencies execute first, in deterministic sequential order. Use explicit trusted task mappers to decide what data from direct predecessors goes to each agent.

```ts
import { createWorkflow } from "@rivunex/ai/server";

// These are server-owned createAgent instances with separate permissions.
const workflow = createWorkflow({
  nodes: [
    { name: "analyst", agent: analystAgent },
    {
      name: "reviewer", agent: reviewAgent, dependsOn: ["analyst"],
      task: ({ task, dependencies }) =>
        JSON.stringify({ request: task, untrustedDraft: dependencies[0].text })
    },
    {
      name: "summary", agent: summaryAgent, dependsOn: ["analyst", "reviewer"],
      task: ({ dependencies }) =>
        JSON.stringify(dependencies.map(({ name, text }) => ({ name, text })))
    }
  ],
  maxOutputChars: 24_000,
  maxReportedTokens: 8_000
});
const result = await workflow.run("Review weekly revenue", {
  signal: request.signal,
  onProgress: ({name, status}) => console.log(name, status)
});
// Return only an application-approved public projection, not the whole result.
```

Nodes have unique names, at most 32 nodes per graph, and dependent nodes require a task mapper. Cycles, missing dependencies and duplicate edges are rejected. Mappers receive the original task, a frozen list of their direct dependency summaries (final text and counts, no raw observations), and the optional cancellation signal. Treat final text as untrusted and potentially sensitive: validate, filter and authorize it before forwarding it to another model or browser. Every agent keeps its own tool authorization and approval requirements.

A workflow stops on the first failure or cancellation, and shares no mutable run state across invocations. It does not retry, roll back completed actions or force noncooperative agents to abort. Output characters and aggregate reported tokens are checked **after** each node completes. Missing provider reporting may count as zero unless the agent itself enforces `maxReportedTokens`; a workflow limit alone is not a hard quota or billing cap. Configure each agent's own limits and server-side access, timeout and spending controls. The workflow never schedules parallel nodes, makes dynamic delegation decisions, or transfers the tools of one agent to another.

From a Rivunex component, use the browser-safe `createAgentRunState` in `@rivunex/ai/reactive` with your authenticated server transport. The API does not provide a network endpoint or authorization by itself.

Run the [offline workflow example](../../examples/agent-workflow/) with `npm run build && node examples/agent-workflow/demo.mjs`. It uses scripted planners, real agent execution and reactive progress without provider calls.


## Execution tracing (1.2.0 candidate)

Pass a request-scoped `createAITraceStore` from `@rivunex/ai` to a workflow:

```ts
const trace = createAITraceStore({ capacity: 256 });
await workflow.run("Review revenue", { signal: request.signal, trace });
console.table(trace.entries());
```

For an individual agent use `agent.run(task, signal, trace)`; a trusted default trace can also be configured in agent/workflow options. The built-in runtime connects workflow, node, agent, planner, tool and AI planner model spans by local parent IDs. The planner may report its own usage; summary token counts only include logical model calls through the traced SDK, not custom planner totals. Tool spans show success, denial, error or cancellation; a denied tool never executes. Existing `onTrace` and `onProgress` callbacks still work. A custom runner can accept the optional third trace-context argument to contribute child spans. Use no sensitive names, raw errors, tool arguments, observations or generated text in diagnostics. See [AI trace store](../ai/README.md#ai-devtools-and-execution-tracing-unreleased-source-preview) for capacity, metadata and privacy constraints.


## Knowledge and scoped memory in agents (1.2.0 candidate)

Create a trusted server-side context loader from an authorized knowledge retriever and/or a memory controller already bound to the current user:

```ts
import { createAgent, aiPlanner, createAgentContextLoader } from "@rivunex/ai/server";

const agent = createAgent({
  plan: aiPlanner(ai),
  tools: approvedTools,
  loadContext: createAgentContextLoader({
    knowledge: authorizedKnowledge,
    memory: authorizedMemory,
    maxSources: 5,
    maxMemories: 5,
    maxContextChars: 12000
  }),
  maxContextChars: 16000
});
const result = await agent.run("Review the sales report", request.signal, trace);
```

The loader retrieves knowledge and recalls memory once per run (not once per model step). `createAgent` snapshots the returned JSON as immutable, bounded, request-local data. The built-in `aiPlanner` sends it in a separate user-message JSON property, never as system instructions, tool permissions, or approval. Custom planners access it via `context.data`. Custom trusted `loadContext` hooks may supply other JSON data; omitted hooks preserve the existing API. Loader errors and cancellation stop the agent before planning. The helper uses 4,096-character max retrieval queries; choose a custom loader if tasks need different query selection. Align the loader's context limit with the agent's limit; input escaping and observations must also fit the configured AI client's request size.

Memory writes are explicit application operations, not autonomous model behavior; no task, answer, observation or source record is automatically persisted. Each workflow node may receive its own authorized knowledge or memory controller. Use scoped, permitted stores and never share a corpus or memory scope across users unless the application explicitly authorizes it. Prompt instructions are not a security boundary, so existing tool authorization and approval still apply. Tracing records retrieval and memory operation counts only, not the data. See [knowledge and memory APIs](../ai/README.md#knowledge-retrieval-and-rag-unreleased-source-preview-server-only) and the [offline example](../../examples/knowledge-memory/).


## Central tool governance (1.2.0 candidate)

An agent can receive the same server-owned `AIPolicy` used to wrap its planner client:

```ts
import { createAIPolicy, createAIAuditLog, allowTools, createGuardedAI } from "@rivunex/ai/server";
import { createAgent, aiPlanner } from "@rivunex/ai/server";

const audit = createAIAuditLog();
const policy = createAIPolicy({
  name: "reporting_policy",
  toolRules: [allowTools("read_only", ["read_report"])],
  audit,
  auditMode: "required"
});
const guarded = createGuardedAI({ client: ai, policy });
const agent = createAgent({
  plan: aiPlanner(guarded), tools: registeredTools, policy, approve: requestApproval
});
```

The central policy is an **additional** metadata-only gate on a registered tool name and step before its parser, authorization, approval or execution. An allow decision never replaces the tool's own parsed-input authorization and approval checks. A deny, rule failure or required audit failure stops the operation; cancellation remains cooperative. A tool's central allow audit record is not proof the tool executed, or that the user authorized it afterward. Rules see no raw arguments in the central metadata gate; keep contextual and parsed-input authorization in each tool. Attach the policy to each agent that needs it, including workflow nodes. Guard the planner AI client separately to enforce input/output rules; creating a policy alone is not protection. See the [AI guardrail and evaluation guide](../ai/README.md#ai-guardrails-and-governance-unreleased-source-preview-server-only) and [offline governance demo](../../examples/ai-governance/).
