# Rivunex UX Studio

The official docs offer free scripted samples or live OpenAI, Claude and Gemini using a temporary BYOK credential. This **local example** supports real model calls using **server-configured** models. It does not accept credentials in the browser or return them from the API.

## Run locally

From the repository root:

```sh
npm ci --ignore-scripts
npm run build
npm run dev:ux
```

Open http://127.0.0.1:4321. Choose the project management dashboard, product landing page or customer intake form; revise with "dark", "light", or "compact"; toggle desktop/mobile; download TSX, CSS and JSON. For real model calls, configure any subset of these environment variables in the **local shell or a secure environment** before starting the studio:

| Provider | Model variable | Credential variable | Optional/configured URL |
| --- | --- | --- | --- |
| OpenAI | RIVUNEX_UX_OPENAI_MODEL | OPENAI_API_KEY | Fixed |
| Anthropic Claude | RIVUNEX_UX_ANTHROPIC_MODEL | ANTHROPIC_API_KEY | Fixed |
| Google Gemini | RIVUNEX_UX_GEMINI_MODEL | GEMINI_API_KEY | Fixed |
| Local | RIVUNEX_UX_LOCAL_MODEL | None | RIVUNEX_UX_LOCAL_URL (loopback only) |
| Compatible HTTPS | RIVUNEX_UX_COMPATIBLE_MODEL | RIVUNEX_UX_COMPATIBLE_KEY | RIVUNEX_UX_COMPATIBLE_URL (trusted HTTPS only) |

Model IDs are chosen by developers according to their own provider access. Do not commit keys, pass them in prompts, or enter them into browser storage. Select a configured provider, enter a design brief (no credentials or private client data), and click Generate UX. Live calls may cost money; revision sends the current document and new brief to the selected provider. The example uses the existing Rivunex AI adapters; fixture tests do not establish live model quality or account access.

Only local same-origin requests are accepted; the server binds to 127.0.0.1, checks Host and Origin, caps input, supports cancellation/timeout, disables caching and permits one concurrent generation. Do **not** publish or proxy this local server for other users. A hosted studio requires authentication, authorization, quotas/cost controls, secure per-user provider configuration, rate limiting, monitoring and retention decisions. The official hosted demo uses a separate bounded BYOK handler; it never proxies this local server.

Exported files are source prototypes, not complete working applications. Use the web starter with the downloaded TSX and CSS, review the results, wire up your own actions. Preview is sandboxed with no script/remote assets, navigation or form submission.
