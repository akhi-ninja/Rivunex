# Rivunex UX 0.1.0 — release candidate

Independent experimental SDK for prompt-to-UI design, revision and editable source export. Compatible with published @rivunex/ai 1.2.0 and web core 1.0.0. The existing web and AI packages are not republished. Source workspace version stays private.

## Try it

[Official UX Studio](https://www.rivunex.org/docs/ux/) includes free sample layouts. Select OpenAI, Anthropic Claude or Google Gemini for real generation. Enter the exact text-generation model ID available in your account and a restricted temporary provider key. No shared provider credentials are used. The key is transferred to the site's server over HTTPS for that request, forwarded to the selected official API, and cleared from the field. Studio does not persist keys or log request bodies; the provider bills your account. Hosting may incur normal Vercel charges. Revoke the test credential and avoid private client data. Local Studio is available for developers who prefer not to send their key to the site.

## Install after publication

```sh
npm install @rivunex/ux@0.1.0
```

Until npm approval, use the source checkout. Configure model credentials on your application server separately:

```ts
import { createUXEngine } from "@rivunex/ux/server";
import { exportUXSource } from "@rivunex/ux";

const ux = createUXEngine({
  provider: "openai",
  model: process.env.RIVUNEX_UX_OPENAI_MODEL!,
  apiKey: process.env.OPENAI_API_KEY!
});
const { document } = await ux.generate({ prompt: "Create a customer intake dashboard" });
const revised = await ux.generate({ prompt: "Make it compact", previous: document });
const { tsx, css } = exportUXSource(revised.document);
```

Use trusted server model configuration for Claude, Gemini, local and compatible providers, or pass an existing Rivunex AI client/router. See the [SDK reference](../../packages/ux/README.md). Data is validated against a bounded schema and rendered in a sandbox, never executed as arbitrary model code. Output is an editable visual prototype, not a working backend, arbitrary-code builder, or accessibility certification. Incompatible or invalid model output fails closed.

## Maintainer release procedure

1. Merge the reviewed release PR and wait for all five successful workflows on the exact main push. For this standalone UX 0.1.0 package only, the owner may explicitly opt in to deferring a never-started, unassigned macOS iOS runner (queued or cancelled before assignment) if Android and every other main check passed. Assigned, started or failed iOS tests are not eligible. No native package is published, and this does not claim iOS passed.
2. Review the isolated `rivunex-ux-candidate` artifact and main CI summary: run ID, commit SHA and SHA-256 of release-plan.json. This candidate contains only UX 0.1.0 with the exact AI 1.2.0 dependency.
3. Dispatch **Stage or verify @rivunex/ux 0.1.0** on main with the reviewed inputs and explicit **stage ux 0.1.0**. Select allow_unassigned_ios only if that narrow owner-approved exception is needed. It defaults to false. The workflow uses the existing protected npm-release environment. A new package name may create a 0.0.0-stage placeholder on npm. No direct publishing.
4. Compare the staged archive and approve on npm using owner 2FA. Resume only after reconciling an interrupted staging attempt.
5. Dispatch **verify ux 0.1.0** with the same reviewed inputs; verify public integrity, latest tag, provenance, and a fresh registry installation. Update site and README from release candidate to published only after verification.
