# Rivunex AI DevTools — local execution inspector

```sh
npm ci --ignore-scripts
npm run build
npm run dev:ai-devtools
```

Run the browser-only sample to inspect a bounded timeline of correlated application workflow, node and actual SDK model spans, including structured output, streaming, failure and cancellation. The local workflow grouping is created explicitly with the trace context; it is not the server-side agent executor. No provider credentials, network or paid model calls are used. Filter by outcome and clear traces. The metrics count retained logical model requests, reported token usage and mean finished-model duration (not billing or lifetime totals).

For actual server-side agent and workflow spans, run `node examples/agent-workflow/demo.mjs` after building the workspace. Production sharing of trace data requires an application-owned authenticated, authorized, redacted transport. Never expose a shared server trace store to anonymous clients. Use a store per request, session or other authorized scope.
