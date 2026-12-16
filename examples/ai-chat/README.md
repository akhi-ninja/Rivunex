# Rivunex chat example

Run this experimental app from a Rivunex source checkout. It uses the optional AI workspace, the public web runtime and Vite. The default mode needs no model account, credentials or external requests after installing dependencies.

## Quick start

Use Node.js 24 or Node.js 22.x from 22.13 onward. Run these commands in the repository root.

```sh
npm ci --ignore-scripts
npm run build
npm run dev:ai
```

Open **http://127.0.0.1:4317/**. Choose **Explain signals**, wait for the answer, then ask “Show me an example.” Try **Stop** during the next response. **Clear** erases the conversation in this page. Restart the server after editing the source or changing providers.

## Connect a provider

Choose one provider per server process. Set the environment variables in the shell or a secret manager before starting the server. The example does not read .env files. Leave the provider unset to run with scripted replies.

| RIVUNEX_AI_PROVIDER | RIVUNEX_MODEL | Additional server settings |
| --- | --- | --- |
| demo | Unused | None |
| openai | A Chat Completions model ID | OPENAI_API_KEY |
| anthropic | A Messages API model ID | ANTHROPIC_API_KEY |
| gemini | A Gemini model ID without the models/ prefix | GEMINI_API_KEY |
| local | Name of an installed model | Optional RIVUNEX_LOCAL_URL for a loopback Chat Completions endpoint |

For a running local server, set the provider and replace `your-model-id` with an installed model. The default URL is `http://127.0.0.1:11434/v1/chat/completions`.

```sh
RIVUNEX_AI_PROVIDER=local RIVUNEX_MODEL=your-model-id npm run dev:ai
```

In PowerShell, set the two variables in the current terminal.

```powershell
$env:RIVUNEX_AI_PROVIDER = "local"
$env:RIVUNEX_MODEL = "your-model-id"
npm run dev:ai
```

Cloud requests send your prompt and recent history to the selected service and can incur charges. Use sample text. Keep credentials out of client code and all VITE_ variables.

## How the example works

- [main.tsx](main.tsx) renders a signal-driven transcript with text nodes. The same component runs in the docs with an in-browser sample provider.
- [server.mjs](server.mjs) accepts local browser requests, selects the provider from the environment and passes streaming responses through the Fetch handler.
- [demo.ts](demo.ts) provides deterministic examples. It does no inference.
- [build.mjs](build.mjs) uses the Rivunex compiler and runtime boundary plugin. The browser receives only the compiled client and styles.

The app sends up to 32,000 UTF-16 code units of conversation text, leaving room for the system message within the server's 32,768 limit. Older exchanges drop out in complete pairs as the conversation grows. If the question alone exceeds the limit, shorten it in the input and send again.

This is a local development server. Anyone with access to the loopback interface can send requests. For a hosted app, use your own authenticated server route with origin checks, per-user quotas, request limits and timeouts. See the [AI reference](../../packages/ai/README.md).

## Verification

After the workspace build, run `npm run test:ai`. Tests use protocol fixtures and a loopback HTTP server. They require no paid account and cannot establish live support for a specific model.
