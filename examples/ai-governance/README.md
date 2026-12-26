# AI governance and evaluation demo

From the repository root:

```sh
npm ci --ignore-scripts
npm run build
node examples/ai-governance/demo.mjs
```

The sample runs a deterministic three-case regression gate with a scripted provider: a permitted request, a literal injection heuristic, and a disallowed-output fixture. It verifies that a prohibited streamed response releases zero events and an agent's central tool allowlist prevents an otherwise authorized write. The local audit records stage decisions and static tool metadata, not prompts, output strings or tool inputs. The example exits nonzero if assertions or the release gate fail.

The literal heuristic is deliberately small and not a general prompt-injection detector or content moderation service. The example has no credentials, network requests, or paid inference. Production applications must implement policy rules appropriate to their data, actions, users and provider; real model evaluations require explicitly configured model calls. For durable audit, supply a trusted audit sink with appropriate access control and retention. The reference log is process-local and bounded, not tamper-evident or a compliance certification.
