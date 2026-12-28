# Rivunex UX 0.1.0

**Status:** published to npm on December 28, 2026. Public latest tag, reviewed archive integrity, provenance and an isolated registry consumer installation were verified. Created by Akhil Gopinath; MYC.dev is Rivunex’s Platinum sponsor.

Independent experimental SDK for prompt-to-UI design, revision and editable source export. Compatible with published @rivunex/ai 1.2.0 and web core 1.0.0. The existing web and AI packages are not republished. Source workspace version stays private.

## Try it

[Official UX Studio](https://www.rivunex.org/docs/ux/) includes free sample layouts. Select OpenAI, Anthropic Claude or Google Gemini for real generation. Enter the exact text-generation model ID available in your account and a restricted temporary provider key. No shared provider credentials are used. The key is transferred to the site's server over HTTPS for that request, forwarded to the selected official API, and cleared from the field. Studio does not persist keys or log request bodies; the provider bills your account. Hosting may incur normal Vercel charges. Revoke the test credential and avoid private client data. Local Studio is available for developers who prefer not to send their key to the site.

## Install

```sh
npm install @rivunex/ux@0.1.0
```

[View @rivunex/ux 0.1.0 on npm](https://www.npmjs.com/package/@rivunex/ux/v/0.1.0). Configure model credentials on your application server separately:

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

## Release verification

- [Reviewed main CI candidate](https://github.com/akhi-ninja/Rivunex/actions/runs/52390078313), commit `9a77e8908d227d28acbfb1f5b42960a1609a3b05`.
- [Protected npm staging](https://github.com/akhi-ninja/Rivunex/actions/runs/52391171776), followed by maintainer 2FA approval.
- [Public package verification](https://github.com/akhi-ninja/Rivunex/actions/runs/52393610244) passed, including the exact public latest tag, provenance and independent registry consumer generation, revision and safe export.
- Reviewed plan SHA-256: `c5f2d1be5da456d680e9103cb668f9577c54905a9acef0854351e228ef5c3d36`. Published archive SHA-1: `4b16a3969266abc59ca3a4fb812fc35a154294d3`.
- The staging gate deferred only the never-started, unassigned iOS runner. Android and all four other main checks passed. No native packages were published, and no iOS test success is claimed.

## Maintainer release procedure (for reference)

1. Merge the reviewed release PR and wait for all five successful workflows on the exact main push. For this standalone UX 0.1.0 package only, the owner may explicitly opt in to deferring a never-started, unassigned macOS iOS runner (queued or cancelled before assignment) if Android and every other main check passed. Assigned, started or failed iOS tests are not eligible. No native package is published, and this does not claim iOS passed.
2. Review the isolated `rivunex-ux-candidate` artifact and main CI summary: run ID, commit SHA and SHA-256 of release-plan.json. This candidate contains only UX 0.1.0 with the exact AI 1.2.0 dependency.
3. Dispatch **Stage or verify @rivunex/ux 0.1.0** on main with the reviewed inputs and explicit **stage ux 0.1.0**. Select allow_unassigned_ios only if that narrow owner-approved exception is needed. It defaults to false. The workflow uses the existing protected npm-release environment. A new package name may create a 0.0.0-stage placeholder on npm. No direct publishing.
4. Compare the staged archive and approve on npm using owner 2FA. Resume only after reconciling an interrupted staging attempt.
5. Dispatch **verify ux 0.1.0** with the same reviewed inputs; verify public integrity, latest tag, provenance, and a fresh registry installation. Update site and README from release candidate to published only after verification.
