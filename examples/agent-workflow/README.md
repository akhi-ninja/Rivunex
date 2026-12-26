# Offline multi-agent workflow

From the repository root:

```sh
npm ci --ignore-scripts
npm run build
node examples/agent-workflow/demo.mjs
```

Three scripted agents execute in dependency order (analyst → reviewer → summary). The analyst reads fictional sales via an explicitly authorized read-only tool; the other agents receive only direct predecessor summaries. The reactive controller prints node status and validates the public final result.

This is a Node-only source preview with no provider account, external network request or paid model call. For a real browser integration, implement an authenticated and authorized server endpoint, filter the public response, and use the client-safe reactive controller with your transport. Do not expose server-only imports, credentials, observations or sensitive predecessor text to the browser.

The demo also records the real workflow, agent, planner and tool spans with the opt-in trace store and prints their parent IDs and durations.
