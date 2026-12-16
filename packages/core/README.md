# @rivunex/core

[Web 1.0.0 on npm](https://www.npmjs.com/package/@rivunex/core/v/1.0.0) · [Quick start](https://rivunex-akhininjas-projects.vercel.app/docs/getting-started/) · [Guide](https://rivunex-akhininjas-projects.vercel.app/docs/components/)

```sh
npm install @rivunex/core@1.0.0
```

Platform-neutral synchronous component setup and ownership. `component` preserves a typed setup function; `instantiate` executes setup once and returns its output, owner and disposer. Context values inherit from explicit or current component owners; `provide`, `inject` and `onDispose` are synchronous setup APIs. Props are read-only by convention; reactive props can be supplied as signals. The DOM renderer and TSX compiler are separate packages. Context is synchronous. Owners must be disposed when a component or request ends.

## Client lifecycle

Register `onMount` during synchronous component setup. Hooks run in registration order after the renderer attaches the component’s own output. Later siblings may still be mounting. Hook reads are untracked and have access to inherited context. Return a synchronous cleanup function or use `onDispose`. Cleanup runs once in reverse registration order. Use a separate effect for reactive work.

Server rendering never runs mount hooks. Custom client renderers call `instance.commitMount()` after attaching output and dispose the instance if attachment or a hook throws. Calling it again or after disposal has no effect.

## Shared async resources

`createResource(loader, options)` shares in-flight work for each key within one resource. Keys use Map equality, so prefer stable IDs and include every input that affects the result. Create a fresh resource for each server request or signed-in session.

```ts
import { createResource } from "@rivunex/core";

const reports = createResource(async (id: string, signal) => {
  const response = await fetch("/reports/" + encodeURIComponent(id), { signal });
  if (!response.ok) throw new Error("Report unavailable");
  return response.text();
}, { ttlMs: 30_000, maxEntries: 20 });

const summary = await reports.load("weekly");
reports.invalidate("weekly");
```

Pass an optional AbortSignal to `load(key, signal)` to cancel one caller. When the last caller leaves, the loader receives an abort signal. `invalidate(key)` cancels every caller for that key and removes the cached value. `clear()` does this across keys. Neither method triggers a reload.

Only successful results can be cached. Set `ttlMs` above zero to enable caching. The default limit is 100 entries, with least recently used entries evicted first. Set `maxEntries` to zero to disable retention.

Automatic retries are off by default. For idempotent reads, set `retries` to at most 10 extra attempts. The delay starts at `retryDelayMs` (default 250) and doubles up to 30 seconds. Return false from `shouldRetry(error, failedAttempt)` to stop early. Attempts start at 1. Without a filter, every loader failure is eligible.

## Forms

Use `createForm(initial, { validate, onSubmit })` for a flat record of strings and booleans. A synchronous validator receives the whole record, so it can compare multiple fields. Return a map of field names to messages. Missing or empty messages mean the field passed. Validate incoming values on the server as well.

```ts
import { createForm } from "@rivunex/core";

const form = createForm({ email: "", confirm: "" }, {
  validate: v => ({
    email: v.email.trim() ? "" : "Enter your email",
    confirm: v.confirm === v.email ? "" : "The addresses must match"
  }),
  async onSubmit(values, signal) {
    const response = await fetch("/profile", {
      method: "POST", signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: values.email })
    });
    if (!response.ok) throw new Error("Save failed");
  }
});
```

Read `form.values()`, `form.valid()` and `form.dirty()` reactively. Each `form.field(key)` provides `value()`, `set(value)`, `dirty()`, `touch()`, `touched()` and `error()`. Errors appear after touch or submission. Dirty compares against the initial values, including after a successful save.

`await form.submit()` returns true on success. Invalid, duplicate, cancelled and failed attempts return false. Use `form.submitting()` to disable the submit button. The handler receives a frozen snapshot. A failure for the current snapshot is available through `form.submitError()`. Show a safe message to the user. Editing clears prior failures.

`form.cancel()` aborts the signal and ignores late results. Forward the signal to your request. `form.reset()` also restores defaults and clears touched state and failures. The DOM helper `bindForm` cancels on removal. In other renderers, call `form.cancel()` when disposing the form.
