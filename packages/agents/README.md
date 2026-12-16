# @rivunex/agents

> **Experimental workspace.** This package is outside the [web 1.0 release](https://rivunex-akhininjas-projects.vercel.app/docs/releases/). See the [guide](https://rivunex-akhininjas-projects.vercel.app/docs/ai/) for context.

Optional experimental server-side, sequential agent orchestration built on @rivunex/ai. Register explicit tools with a typed parser, authorization callback and execution function. Approval defaults to required; explicitly set approvalRequired:false only for operations that do not need per-call consent. A trusted approval callback must verify the actual validated input and current user; never delegate approval to the model. Tool authorization always runs before approval. Each invocation has request-local observations and counters.

```ts
import {createAgent,defineTool,aiPlanner} from "@rivunex/agents";
const double=defineTool({
  name:"double",description:"Double a number",
  parse(input){if(typeof input!=="number"||!Number.isFinite(input))throw Error("Expected number");return input;},
  authorize:()=>true,approvalRequired:false,run:input=>input*2
});
const agent=createAgent({tools:[double],plan:aiPlanner(ai),maxSteps:5,maxToolCalls:2});
const result=await agent.run("Double 21");
```

The aiPlanner adapter requests and validates JSON decisions through the existing SDK. It is not provider-native function calling. The planner sees registered tool names/descriptions and prior JSON observations; custom planners can supply any trusted model adapter. Tools are sequential, allowlisted, validated, authorized and optionally approved before execution. No automatic retries. Observations and final output have character limits. JSON snapshots reject accessors, nonplain objects and cycles, and freeze copied values. The model is untrusted; prompt instructions do not guarantee resistance to injection. Do not send secrets or unnecessary private data in observations. Tools and parsers are trusted code; validators must not have side effects. Tool output size is checked after execution, so an oversized response cannot undo an operation. A cancellation signal prevents later work but cannot undo completed actions or force a noncooperative provider/tool to stop. maxReportedTokens checks provider-reported usage after each planning call; it is not a hard billing cap and a single call can exceed it. Missing usage fails closed when configured. Trace callbacks expose step and tool names only, not payloads. Returned observations may contain application data; do not blindly expose them to clients.

Enable Vite runtimeBoundaries to reject agent execution imports in browser graphs. This is a convention, not a sandbox. No automatic browser RPC, durable memory, parallel/multi-agent workflows, native function calling, persisted approval UI, tool output schema validator beyond JSON, retries or distributed orchestration yet. No live model requests are made by tests.
