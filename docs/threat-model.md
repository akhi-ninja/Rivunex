# Threat model — development baseline

This model covers the Rivunex source workspaces and the [published web packages](releases/web-1.0.md). Applications should review their own data flows separately. Review this model for material architecture changes and each public release. This is a preliminary analysis, not a penetration test or an independent security assessment.

## Assets and trust boundaries

Assets include source integrity, package credentials, build artifacts, application identity, session data, SSR request isolation, private model credentials, agent permissions, offline payloads and native device data. Boundaries: browser/server, user input/application handlers, generated HTML/browser, build source/compiler, AI provider/tool execution, MCP transport/remote server, native JS/OS host, local storage/backend, contributor/CI/release publisher. Treat network data, model output, remote tool descriptions and persisted client data as untrusted. Trusted application code, validators, policies and host adapters remain privileged.

| Surface | Threat | Existing or required mitigation | Residual verification |
|---|---|---|---|
| Renderer/SSR/hydration | Script injection, malicious URLs, unexpected markup | Escaped SSR, restricted tags/properties, URL scheme checks, trusted hydration input | Real-browser security corpus; review parser edge cases and unsafe application extensions |
| Router/server/actions | Open redirect, path ambiguity, unauthorized mutation, CSRF | Local URL validation, explicit authorization, exact origin checks, typed input/output validation | Adversarial path normalization, proxy/origin deployment tests; application auth required |
| Request isolation/cache | Cross-user data leakage, cache poisoning | Request-local state, explicit public ISR namespace and paths | Concurrent tenant tests and deployment cache policy |
| Compiler/Vite | Server secret bundled in browser, malicious build input | Opt-in runtime boundary checks, trusted source | Inspect emitted bundles; opaque imports and custom plugins not covered |
| AI SDK | Credential disclosure, hostile provider, oversized response | Server-only adapter, HTTPS trusted endpoint, bounded output | Provider-specific review, live integration, secret rotation; no arbitrary endpoint trust |
| Agent/MCP | Prompt injection, unauthorized tool execution, replay | Explicit tool registration, local validation, authorization, default approval, bounded sequential execution | Verify identity/consent, idempotency, transport authentication and message limits; no prompt-injection guarantee |
| Offline | Tampered data, duplicate delivery, cross-account leakage | Versioned envelope, bounded queue, explicit conflict handling | Server authorization/idempotency, per-user storage, no cross-tab locking or encryption |
| Native | Privileged JS execution, resource leaks, device privacy | Trusted bundled code only, restricted host operations, policy-gated device contracts | Swift/Kotlin build/device validation, permission and lifecycle review; not a sandbox |
| Dependencies/CI | Malicious dependency, compromised action, artifact substitution | Audit, dependency review, CodeQL, limited permissions, no lifecycle scripts | Reviewed lockfile, immutable action pins, provenance, native dependency inventory |
| Release | Credential compromise, wrong package/version, unreviewed tarball | Private source workspaces, reviewed web archives, explicit staging approval and npm 2FA | Trusted publishing setup, package content audit, signed/attested release evidence |

## Release review

Record release commit, reviewer, date, changed trust boundaries, test evidence, unresolved threats, remediation owner and decision. Critical/high exploitable findings block release. Document non-exploitability with evidence and review; do not equate a successful CI job with security certification. No real-device or live provider security validation has been completed. Native and AI packages must not be described as production-ready until corresponding gates are met.
