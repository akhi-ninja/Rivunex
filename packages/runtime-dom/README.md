# @rivunex/runtime-dom

[Web 1.0.0 on npm](https://www.npmjs.com/package/@rivunex/runtime-dom/v/1.0.0) · [Quick start](https://rivunex-akhininjas-projects.vercel.app/docs/getting-started/) · [Guide](https://rivunex-akhininjas-projects.vercel.app/docs/components/)

```sh
npm install @rivunex/runtime-dom@1.0.0
```

Direct DOM runtime. No virtual DOM or React/Vue dependency. It uses explicit mount instructions and reactive readers. The Rivunex compiler lowers supported TSX to these instructions.

```ts
import { signal } from "@rivunex/core";
import { mount, element, text } from "@rivunex/runtime-dom";

const dispose = mount(document.querySelector("#app")!, () => {
  const count = signal(0);
  return element("button", {
    events: { click: () => count.update(n => n + 1) }
  }, [text(() => "Count: " + count())]);
}, {});
```

Use `when` for conditional branches, `each` for keyed lists (unique stable keys, item/index readers), and `child` for nested components. Dispose the application to release owned nodes and listeners. Mount functions are synchronous and should be used only within their owner lifetime.

HTML/SVG elements, primitive attributes, selected DOM properties, explicit event listeners and CSS property bindings are supported. Raw HTML, executable URL schemes, inline handlers and several active-content elements are blocked by default. This is not a general HTML sanitizer; tags, styles, URLs and event handlers should be trusted application inputs or separately validated. No arbitrary untrusted markup rendering.

## Keyed updates

Use stable, unique keys for editable rows. The client and hydration renderers retain a longest ordered subsequence of existing rows and move only the remaining ranges. An unchanged key order skips move planning. A failed new row mount rolls back earlier additions before removing old rows. User callbacks and cleanup side effects are outside this rollback.

Moving a range can temporarily detach its elements. Rivunex attempts to restore focus and text selection for a moved input or textarea unless another element has taken focus. Blur and focus events may still fire. This does not preserve contenteditable ranges, shadow-root selections or an active input method composition.

## Mount failures

```ts
import { child, element, errorBoundary, text } from "@rivunex/runtime-dom";

const panel = errorBoundary(
  child(() => text("Connected"), {}),
  (_, retry) => element("button", {
    attrs: { type: "button" },
    events: { click: retry }
  }, [text("Retry connection")]),
  { onDiagnostic: event => console.info(event.phase, event.attempt) }
);
```

Use the retry callback from a user action after the fallback has mounted. It removes the fallback and remounts just the failed subtree. Other inputs keep their edits. Older retry callbacks stop working after use or disposal. Each attempt starts fresh, so release resources in component cleanup and keep setup safe to repeat.

An initial fallback failure propagates to an enclosing boundary or the root. If the fallback itself fails on a later retry, a generic message replaces it. This boundary covers synchronous setup, DOM insertion and mount hooks. Handle event handlers, later reactive updates and hydration separately. Use Suspense for asynchronous loading.

### Runtime diagnostics

Pass an optional `onDiagnostic` callback to errorBoundary, Suspense or lazy. Each frozen event contains only the boundary kind (mount or async), the phase and a one-based attempt number. The mount phases are content, fallback and cleanup of a retry view. Async phases are load, ready, fallback (pending or error UI) and cleanup (during view replacement). A cancelled request does not report late failures.

The callback receives no exception, props or request data. The application decides where to send events. Reporting failures, including rejected promises, do not interrupt recovery. Keep reporters free of application state changes and display a safe message to users.

### Debug a component failure

Create one inspector per app in development. Give each boundary a fixed code label so that two panels failing on the same attempt are distinguishable. For example, this deliberately failing loader lets you inspect a retry.

```ts
import { createRuntimeInspector, element, Suspense, text } from "@rivunex/runtime-dom";

const inspector = createRuntimeInspector(20);
const record = inspector.forComponent("Dashboard.Reports");
const reports = Suspense({
  async load(): Promise<string> { throw new Error("Demo failure"); },
  ready: value => text(value),
  error: (_, retry) => element("button", { events: { click: retry } }, [text("Retry")]),
  onDiagnostic(event) {
    record(event);
    console.table(inspector.snapshot());
  }
});
```

Mount `reports` in the app and click Retry. The console shows two rows for Dashboard.Reports with phase `load`, attempts 1 and 2, and a hint to check the loader or lazy import. A failure rendering the loaded result instead reports `ready`. For just the hint, call `formatRuntimeDiagnostic(event)` without creating an inspector.

Pass `inspector.forComponent("Cart")` directly as `onDiagnostic` to record silently. Snapshots are frozen, oldest first, and keep the latest 50 failures by default. Choose an integer limit from 1 to 1000. Use `inspector.clear()` to reset the history without disconnecting reporters. Older snapshots remain unchanged. Successful retries do not produce entries.

Labels start with an ASCII letter, underscore or dollar sign and allow digits, dots and hyphens after the first character. The maximum length is 80 characters. Never derive labels from user input. Invalid labels and limits throw during setup. Omit the inspector in production. No global hooks, network requests or automatic logging are installed.

### Inspect failures in the browser

In a Vite client entry, mount a panel next to the app. This example uses the same inspector as the boundary reporters above. Place the host outside any hydrated tree.

```ts
import { mountRuntimePanel } from "@rivunex/runtime-dom";

if (import.meta.env.DEV) {
  const removePanel = mountRuntimePanel(document.body, inspector);
  import.meta.hot?.dispose(removePanel);
}
```

The panel shows existing failures and updates as new ones arrive. Try the failing loader above, click Retry and filter by `Reports` or `load`. The newest attempt appears first. Press Enter on the heading to collapse the panel. Recording continues while collapsed.

Clear history removes **all** entries from the shared inspector, including filtered rows. It leaves the app and its retries alone. Call the returned cleanup function when the app unmounts. This removes only that panel and preserves history for any other views.

For custom views, call `inspector.subscribe(listener)` and use the returned function to unsubscribe. Read `snapshot()` once when mounting. Subsequent changes are batched into a microtask. A listener that throws or rejects does not block other views. The built-in panel uses a shadow root with inline styles and sends no data over the network.

### Inspect selected signal values

During component setup, wrap the getter used by a specific DOM binding. Pass the same inspector to `mountRuntimePanel`. The panel adds a Live bindings section when a tracked getter first runs.

```ts
import { signal } from "@rivunex/core";
import { createRuntimeInspector, element, text } from "@rivunex/runtime-dom";

const inspector = import.meta.env.DEV ? createRuntimeInspector() : undefined;
function Counter() {
  const count = signal(0);
  const display = inspector?.trackBinding("Counter", "count", count) ?? count;
  return element("button", { events: { click: () => count.update(n => n + 1) } }, [
    text(display)
  ]);
}
```

After one click, the row shows `Counter.count`, `0 → 1` and one change. The wrapper reads the original getter exactly once per invocation. It counts changes to the displayed preview, so a batch may produce just one change. It does not measure component renders or every signal write. Use one wrapper per binding during setup. Its row is removed on owner disposal. Repeated instances have independent rows even when their labels match.

Only select non-sensitive values. Numbers, booleans, null and undefined are visible. Strings show up to 80 characters. Other values appear as `[hidden]` without property inspection. Use a safe derived getter for complex state. The panel displays values as text. Clearing failures leaves live bindings intact.

`inspector.bindings()` returns a frozen snapshot. The inspector limit bounds live rows separately from failure history. When full, additional getters continue to work and can appear on a later read after space becomes available.

### Profile a component tree

Wrap each component definition once in a development build. Mount the panel with the same inspector. The following parent and child share a signal.

```ts
import { signal } from "@rivunex/core";
import { child, createRuntimeInspector, element, mount, mountRuntimePanel, text } from "@rivunex/runtime-dom";

const inspector = createRuntimeInspector();
const count = signal(0);
const Badge = inspector.profile("Badge", () =>
  text(inspector.trackBinding("Badge", "parity", () => count() % 2))
);
const App = inspector.profile("App", () =>
  element("button", { events: { click: () => count.update(n => n + 2) } }, [
    text("Parity "), child(Badge, {})
  ])
);
const removePanel = mountRuntimePanel(document.body, inspector);
const stop = mount(document.querySelector("#app")!, App, {});
```

Click the button once. The Badge row shows two reads and one unchanged preview because adding two preserves parity. Check whether repeated calculations are expensive before optimizing. Truncated strings and hidden objects can also share the same preview.

- **Setup** measures the synchronous setup function in milliseconds. DOM insertion, mount hooks and browser paint happen separately.
- **Reads** counts successful tracked getter calls under the nearest profiled owner with a matching label. Give the binding the same component label as the wrapper. Total time covers those getters, including the initial read.
- **Tree** groups live instances by their nearest profiled ancestor. IDs distinguish repeated names. Unwrapped components are omitted. At the inspector limit, new components still run without collecting a profile.

Use `inspector.components()` for a frozen snapshot. Calling `stop()` removes the app and its profiles. Call `removePanel()` separately to detach the display. Keep profiling in development because timers and panel updates add overhead.

### Find a slow setup or binding read

Open **Performance timeline** after mounting a profiled component. Clear the timeline, reproduce a slow interaction, then expand the newest samples. Each meter shows the duration of one successful synchronous call relative to the larger of the threshold and the longest retained sample. A **Slow** badge appears on the sample and its live component when a single call meets or exceeds the threshold.

```ts
// Keep 100 samples and highlight individual calls taking at least 8 ms.
const inspector = createRuntimeInspector(100, 8);
// Use this inspector to wrap components, track bindings and mount the panel.
const report = inspector.profileReport();
const slowReads = report.samples.filter(s => s.phase === "read" && s.slow);
```

The defaults are 50 samples and 16 ms. A threshold of zero highlights every call. This is a debugging aid. It does not measure a full browser frame, asynchronous work or paint. Calls can overlap, so adding durations may double-count nested work.

**Download JSON** saves a versioned snapshot locally. Samples appear in completion order, oldest first. Each records a component ID and label, phase, optional binding label, start time relative to the performance time origin, duration in milliseconds and slow flag. Reports exclude binding values, props, failures and stacks. Use non-sensitive labels and review the file before sharing.

The timeline retains samples after unmount. At capacity it evicts the oldest completed entry and increments `dropped`. A component loses its badge when its last slow sample leaves the timeline. **Clear timeline** or `inspector.clearTimeline()` resets samples and the dropped count while preserving lifetime totals, live bindings and failure history.

## Element refs

Pass `ref` in the element options to receive the inserted element after its children attach. Callback refs receive `null` on disposal. Object refs clear only if they still point at the disposed node. Use one ref per live element. A throwing ref participates in synchronous mount recovery.

## Async content

`Suspense` displays a pending view while loading data. Read signals synchronously in `load` to restart when the selection changes. Forward the abort signal to cancel work on replacement or disposal. A late result cannot replace the current view.

If the pending view throws, Rivunex removes its owned content and displays `Loading…` while the request continues. If the error view throws, Rivunex displays `Unable to load content`. A cleanup error during replacement is reported through `onDiagnostic` and does not hide a valid result or replace the original render error. Cleanup that starts a newer request invalidates the previous result. Final unmount still propagates disposal errors to the caller.

```ts
import { signal } from "@rivunex/core";
import { Suspense, element, text } from "@rivunex/runtime-dom";

const selected = signal("weekly");
const panel = Suspense({
  load: async signal => {
    const response = await fetch("/reports/" + encodeURIComponent(selected()), { signal });
    if (!response.ok) throw new Error("Report unavailable");
    return response.text();
  },
  pending: text("Loading report…"),
  ready: value => text(value),
  error: (_, retry) => element("button", {
    attrs: { type: "button" }, events: { click: retry }
  }, [text("Retry report")])
});
```

The error view handles load failures and errors mounting the ready view. Retry runs the loader again. For shared requests, use a resource from `@rivunex/core` and call `reports.load(selected(), signal)` inside the loader.

Use `const Chart = lazy(() => import("./Chart.js"))` with a default component export and render it with `child(Chart, props)`. Each instance owns its props and lifecycle. The wrapper shares a successful import and releases a rejected promise so retry can call the importer again. Pass `{ pending, error }` as the second argument to customize the views. These boundaries run in the client DOM. Preload server data separately.

## Two-way form binding

```ts
import { createForm } from "@rivunex/core";
import { bindForm, bindField, element, text } from "@rivunex/runtime-dom";

const profile = createForm({ name: "" }, {
  validate: v => ({ name: v.name.trim() ? "" : "Enter your name" }),
  async onSubmit(values, signal) {
    const response = await fetch("/profile", {
      method: "POST", signal, body: new URLSearchParams(values)
    });
    if (!response.ok) throw new Error("Save failed");
  }
});
const name = profile.field("name");
const editor = element("form", bindForm(profile), [
  element("label", { attrs: { htmlFor: "name" } }, [text("Name")]),
  element("input", { ...bindField(name, "name-error"), attrs: { id: "name" } }),
  element("span", { attrs: { id: "name-error", role: "alert" } }, [text(name.error)]),
  element("button", {
    attrs: { type: "submit" }, bindings: { disabled: profile.submitting }
  }, [text("Save")]),
  element("button", { attrs: { type: "reset" } }, [text("Reset")]),
  element("p", { attrs: { role: "status" } }, [
    text(() => profile.submitError() ? "Unable to save. Try again." : "")
  ])
]);
```

Use string fields for text, email, tel, password, search, URL, textarea, single select and radio controls. Give radio buttons a common name and distinct values. Use booleans for checkboxes. Calling `name.set("Jo")` updates the input. Blur marks a field touched. The optional error ID connects the visible message through aria-describedby while invalid.

`bindForm` handles submit and reset without navigation, disables native constraint validation and cancels pending work on removal. Supply validation rules explicitly and check values again on the server.
