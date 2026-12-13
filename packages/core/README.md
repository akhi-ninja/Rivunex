# @rivunex/core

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
