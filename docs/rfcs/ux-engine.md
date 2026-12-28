# RFC: Rivunex UX Engine

Status: implemented; independent experimental UX 0.1.0 published on npm.

## Goal

Turn a natural-language design brief into a validated, editable Rivunex interface. Keep model selection and credentials server-side, produce typed design data rather than executable model code, and support a deterministic preview and source export from the same representation.

## Scope of the first increment

- A private `@rivunex/ux` workspace with client-safe document validation, design tokens, responsive layouts, inert HTML preview and TSX/CSS export.
- `@rivunex/ux/server` generates or revises designs with an existing Rivunex AI client (including its model router) or trusted OpenAI, Anthropic, Gemini, local and custom provider configuration.
- An isolated loopback-only studio with selectable configured providers, fixture mode, prompt/revision, desktop/mobile preview and downloads. No browser-stored key. A separate hosted BYOK trial uses only fixed official cloud endpoints and a one-request authorization credential.
- Strict JSON shapes and size limits; only known semantic blocks; contrast checks for key color pairs; no raw HTML, custom styles, executable expressions, links, remote assets or tool calls. The preview has no script or network privileges and its actions are visual placeholders.
- Export self-contained, editable TSX/CSS to be reviewed before integration. Data shown is prototype content; generated designs have no business logic or backend.

## Non-goals

Image-to-UI, full design-file import, arbitrary application generation, shared-key hosted inference, production-grade multi-tenant authentication/quotas, WCAG certification, actual native output, full design-system extensibility are separate follow-ups.

## Compatibility and release

The stable ten web packages and AI 1.2.0 remain unchanged. The UX workspace follows the private source development version convention. It is explicitly excluded from the historical 25-package alpha archive set and uses its own artifact and isolated registry-consumer verification before public publication. No changes to publishing authorization, stable package source, or their dependency graphs.
