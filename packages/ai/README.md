# @rivunex/ai

> **Experimental workspace.** This package is outside the [web 1.0 release](https://rivunex-akhininjas-projects.vercel.app/docs/releases/). See the [guide](https://rivunex-akhininjas-projects.vercel.app/docs/ai/) for context.

Optional provider-neutral AI foundation. No AI dependency is added to ordinary Rivunex apps. Use createAI with a custom provider implementing generate and optionally stream. The server-only Chat Completions-compatible adapter implements buffered text generation using Fetch, not native SSE streaming. It requires a trusted HTTPS endpoint, rejects redirects, and bounds response bytes. Compatibility with individual providers or model-specific parameters is not certified. Never accept endpoint or credential values from untrusted requests. Never expose the server adapter or credentials to a browser. Enable the opt-in Vite runtime boundary plugin.

```ts
import {createAI} from "@rivunex/ai";
import {chatCompletionsProvider} from "@rivunex/ai/server";
const ai=createAI({model:process.env.MODEL_ID!,provider:chatCompletionsProvider({
  endpoint:process.env.MODEL_ENDPOINT!,apiKey:process.env.MODEL_API_KEY!
})});
const result=await ai.generate({messages:[{role:"user",content:"Explain signals"}]});
```

The core supports text, optional usage/finish metadata, custom async iterable streaming, buffered fallback, caller-supplied JSON validation via structured(), character limits and cooperative cancellation. Structured output parses JSON text; it does not enforce provider-native schema modes. Input and output character limits are not token budgets; maxOutputTokens is forwarded to the provider, not enforced locally. Providers must honor AbortSignal to interrupt blocked work. Unknown provider exceptions are sanitized; custom AIError instances must contain safe public messages. The reactive subpath provides request-local text/status/usage/error signals, cancellation and stale-update suppression. Use a trusted authenticated server-backed transport for browser applications. No automatic retries, fallback routing, tool execution, agent orchestration, persistence, SSE provider adapter, embeddings, multimodal input, or production provider certification yet. Treat model responses as untrusted content; validate outputs and never execute model text as code.
