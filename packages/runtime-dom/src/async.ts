import {
  createComponentOwner,
  effect,
  onDispose,
  signal,
  untrack,
  type Component,
  type ComponentOwner,
} from "@rivunex/core";
import { child, text, type DOMMount } from "./index.js";

import { report, type BoundaryOptions } from "./diagnostics.js";

export interface AsyncFallbacks extends BoundaryOptions {
  pending?: DOMMount;
  error?: (error: unknown, retry: () => void) => DOMMount;
}
export interface SuspenseOptions<T> extends AsyncFallbacks {
  load: (signal: AbortSignal) => Promise<T>;
  ready: (value: T) => DOMMount;
}

/** One independently owned loading boundary. Synchronous reads in load are tracked. */
export function Suspense<T>(options: SuspenseOptions<T>): DOMMount {
  return (parent, owner, before) => {
    const boundary = createComponentOwner(owner);
    const anchor = parent.ownerDocument.createComment("rivunex:async");
    parent.insertBefore(anchor, before ?? null);
    const revision = signal(0);
    let attempts = 0;
    let branch: ComponentOwner | undefined;
    boundary.run(() => {
      onDispose(() => anchor.remove());
      effect(() => {
        revision();
        const attempt = ++attempts;
        const request = new AbortController();
        const live = () => boundary.active && !request.signal.aborted;
        function release(scope: ComponentOwner) {
          // Cleanup may change a tracked signal and synchronously start another load.
          if (branch === scope) branch = undefined;
          try { untrack(() => scope.dispose()); }
          catch {
            if (live()) report(options, { boundary: "async", phase: "cleanup", attempt });
          }
        }
        function show(factory: () => DOMMount) {
          if (branch) release(branch);
          if (!live()) return;
          const scope = createComponentOwner(boundary);
          branch = scope;
          try {
            scope.run(() => untrack(() => {
              const view = factory();
              if (live() && scope.active) view(parent, scope, anchor);
            }));
          } catch (error) {
            release(scope);
            throw error;
          }
        }
        const retry = () => {
          if (live()) revision.update((n) => n + 1);
        };
        const fail = (error: unknown, phase: "load" | "ready") => {
          if (!live()) return;
          report(options, { boundary: "async", phase, attempt });
          if (!live()) return;
          try {
            show(() => options.error?.(error, retry) ?? text("Unable to load content"));
          } catch {
            if (live()) report(options, { boundary: "async", phase: "fallback", attempt });
            if (live()) show(() => text("Unable to load content"));
          }
        };
        try {
          show(() => options.pending ?? text("Loading…"));
        } catch {
          if (live()) report(options, { boundary: "async", phase: "fallback", attempt });
          if (live()) show(() => text("Loading…"));
        }
        if (!live()) return;
        try {
          const task = options.load(request.signal);
          void Promise.resolve(task).then((value) => {
            if (!live()) return;
            try { show(() => options.ready(value)); }
            catch (error) { fail(error, "ready"); }
          }, error => fail(error, "load"));
        } catch (error) {
          fail(error, "load");
        }
        return () => request.abort();
      });
    });
  };
}

/** Resolve the component definition once, but instantiate each mounted copy independently. */
export function lazy<P>(
  load: () => Promise<{ default: Component<P, DOMMount> }>,
  options: AsyncFallbacks = {},
): Component<P, DOMMount> {
  let module: Promise<Component<P, DOMMount>> | undefined;
  return (props) =>
    Suspense({
      ...options,
      load: () =>
        (module ??= Promise.resolve()
          .then(load)
          .then((result) => {
            if (typeof result.default !== "function")
              throw new TypeError("Expected a default component export");
            return result.default;
          })
          .catch((error) => {
            module = undefined;
            throw error;
          })),
      ready: (component) => child(component, props),
    });
}
