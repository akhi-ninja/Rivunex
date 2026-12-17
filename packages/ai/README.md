# @rivunex/ai

Optional streaming chat for [Rivunex web 1.0](https://rivunex-akhininjas-projects.vercel.app/docs/releases/). Each chat tracks its messages, status and token usage with signals. Your server chooses a provider and keeps the credentials.

## Install in a Rivunex app

```sh
npm install @rivunex/ai@1.1.0
```

The package pulls in `@rivunex/core@1.0.0`. Import the chat controller from `@rivunex/ai` and keep `@rivunex/ai/server` on the server. The provider adapters are experimental. See the [interactive guide](https://rivunex-akhininjas-projects.vercel.app/docs/ai/) and [complete chatbot example](https://github.com/akhi-ninja/Rivunex/tree/main/examples/ai-chat).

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

The new adapters implement `generate` by collecting the text stream. Choose a model with text streaming support. Anthropic and Gemini accept one optional leading system message. No automatic fallback, retries, tool execution or multimodal handling is enabled. The adapters are tested with protocol fixtures. Check the live model, service policy and billing settings before enabling it.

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

## Lower-level APIs

`createAI` accepts a custom provider implementing `generate` and optionally `stream`. Without a stream implementation, the client emits one buffered delta. A stream must end with a finish event. The client checks input and output character limits. The requested output token limit is forwarded to the provider. Reported usage cannot enforce a billing cap.

`createAIState` from `@rivunex/ai/reactive` exposes text, status, error and usage signals for the current request. Use `runWithResult(input)` to await a specific outcome. The existing `run(input)` still resolves to void. It supports cancellation, reset and disposal. Supply a cooperative provider and use safe public messages for custom AIError instances. Enable the [Vite boundary plugin](https://github.com/akhi-ninja/Rivunex/blob/main/packages/vite/README.md#explicit-runtime-boundary-plugin) to detect server-only imports in browser code.
