# @rivunex/hydration

[Web 1.0.0 on npm](https://www.npmjs.com/package/@rivunex/hydration/v/1.0.0) · [Quick start](https://rivunex-akhininjas-projects.vercel.app/docs/getting-started/) · [Guide](https://rivunex-akhininjas-projects.vercel.app/docs/rendering/)

```sh
npm install @rivunex/hydration@1.0.0
```

Strict hydration for a restricted component subset with conditional and keyed list boundaries. Compile the server entry with target "server" and render it with renderHydratable. Compile the corresponding browser entry with target "hydration" and call hydrate(container, setup, props) with matching initial data. Existing elements and nonempty text nodes are reused; empty text nodes are inserted between versioned comment markers. Reactive readers and event handlers attach to existing elements. Disposal detaches owned resources but leaves existing server nodes in place.

Mismatch detection checks marker order, text, element type/namespace, expected attributes and selected properties. It does not sanitize existing server markup or validate unexpected attributes. Hydrate only trusted server output. Input value and checked state are preserved during initial attachment; applications should explicitly reconcile user edits. A failed attachment throws HydrationMismatch and cleans listeners/effects; remounting is opt-in. Application setup side effects cannot be rolled back.

Supported: fragments, nested components, ordinary HTML/SVG, static shape, conditional branches, keyed lists with string or finite numeric keys, text and attribute readers, events and JSON state decoding. Unsupported: style bindings, textarea/select/option/title/template, parser-normalized markup (for example implicit table wrappers), hydrating incomplete streams, automatic island discovery and general event replay. These are subsequent phases. Use valid HTML and deterministic initial state. No real-browser or performance guarantees yet.

Structural boundaries retain existing matching nodes, replace conditional branches on changes, and move keyed ranges while updating item/index signals. Duplicate keys are rejected before reconciliation. Root disposal detaches resources and preserves visible nodes; rehydrating mutated markup with different initial data is not guaranteed. Structural updates are not globally transactional if application callbacks or cleanup throw.

## Locating a mismatch

Pass an optional reporter to `hydrate`, `hydrateWhenReady` or the `hydration` field of an island definition.

```ts
import { hydrate, formatHydrationDiagnostic } from "@rivunex/hydration";

hydrate(root, Page, props, {
  onDiagnostic(event) {
    console.warn(formatHydrationDiagnostic(event));
  }
});
```

For a text mismatch, the formatter can produce this message.

```text
Hydration text at root.childNodes[1].childNodes[0].childNodes[1] (throw). Compare initial data, locale and time formatting.
```

Use the path against the DOM at the time of the callback. Indices start at zero and include comment markers, text and whitespace. A missing node can point one position past the last child. A custom mismatch or stream timeout has a null path. Remount can replace the nodes afterward.

The frozen event contains only `reason`, `path` and `policy`. Policy describes the configured response, without predicting whether recovery will succeed. Timeouts always report `throw`. Successful matches and cancellations stay silent. The callback runs before `onMismatch`. Reporter failures are ignored and synchronous signal reads do not subscribe the caller. Avoid changing application state in a reporter.

No logger is installed by default. The structured event excludes markup, text values, list keys and exception messages. The existing `onMismatch` callback still receives the original error, which can contain marker details.

## Independent islands

Use server renderIsland(id, setup, props) to emit a div with an independent hydratable root. On the browser, registerIsland(root, {strategy, load, props}) accepts a trusted asynchronous component loader (for example, a dynamic import of a hydration-compiled entry) and matching props. Strategies are immediate, idle, visible, interaction and manual. Unsupported browser scheduling APIs fall back to a timer or microtask. Static surrounding HTML need not be hydrated. activate() is idempotent while pending or hydrated; dispose() cancels scheduling and detaches resources. A failed handle must be disposed before registration again. By default the first interaction is not replayed or prevented; use immediate hydration for critical controls. Nested/overlapping islands are rejected, and registration is explicit. No automatic discovery, bundler code splitting, shared state orchestration or general event replay is provided. Do not hydrate an enclosing root around these independent roots.

## Mount hooks

Initial hydration queues nested component mount hooks until every server marker and node has matched. Children run before their parent. A mismatch discards pending hooks. If a hook throws, hydration disposes the root, including previous hooks’ registered cleanup, and permits another attempt. Application side effects require explicit cleanup.

## Opt-in recovery and click replay

```ts
hydrate(root, Page, props, { mismatch: "remount", onMismatch: error => console.warn(error.message) });
```

The default mismatch policy is `"throw"`. Remount disposes the failed attempt and runs setup again. It replaces all children of the selected root, which can discard edited form values, focus and selection. Use it only where replacement is acceptable. During remount, Rivunex queues element refs and child mount hooks until it has created the entire replacement. A creation error discards those callbacks. Hooks run child first and can observe later siblings.

If recovery fails, Rivunex restores the original nodes, including live input values. It tries to return focus and text selection to the previously focused control unless focus moved to another control. This applies only to rollback. A successful replacement creates new nodes. If cleanup or focus restoration also throws, an AggregateError preserves the original failure first. Application side effects can still occur. An exception from a mount hook never requests another attempt.

For interaction islands, set `replayClicks: true` to capture up to 16 plain primary clicks on enabled `button type="button"` controls until the loader resolves. Additional eligible clicks are suppressed. The island invokes synthetic clicks in order on the same surviving buttons. Removed or disabled targets are skipped. Links, submissions and modified clicks are excluded. Avoid replay for actions requiring trusted gestures. Failure or disposal clears the queue. The optional `hydration` field accepts the same mismatch options.

## Waiting for streamed HTML

When a client starts before the root is complete, call `hydrateWhenReady` on the dedicated root element. Keep the closing root comment as its final child. The helper checks immediately, then observes direct child changes until the marker arrives. It uses the same validation and mismatch policy as hydrate.

```ts
import { hydrateWhenReady, element, text } from "@rivunex/hydration";

export async function attach(summary: string, signal: AbortSignal) {
  const root = document.getElementById("app")!;
  return hydrateWhenReady(root,
    () => element("main", {}, [text(summary)]),
    {}, { signal, timeoutMs: 10000 });
}
```

A timeout defaults to ten seconds and rejects with HydrationMismatch. A timeout or cancellation leaves partial markup intact even when remount recovery is enabled. The signal cancels only the wait. Call the returned disposer after attachment. The wait requires MutationObserver for incomplete roots.
