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

export interface AsyncFallbacks {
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
    let branch: ComponentOwner | undefined;
    function show(factory: () => DOMMount) {
      untrack(() => branch?.dispose());
      const scope = createComponentOwner(boundary);
      branch = scope;
      try {
        scope.run(() => untrack(() => factory()(parent, scope, anchor)));
      } catch (error) {
        scope.dispose();
        throw error;
      }
    }
    boundary.run(() => {
      onDispose(() => anchor.remove());
      effect(() => {
        revision();
        const request = new AbortController();
        const live = () => boundary.active && !request.signal.aborted;
        const retry = () => {
          if (live()) revision.update((n) => n + 1);
        };
        const fail = (error: unknown) => {
          if (!live()) return;
          try {
            show(() => options.error?.(error, retry) ?? text("Unable to load content"));
          } catch {
            if (live()) show(() => text("Unable to load content"));
          }
        };
        show(() => options.pending ?? text("Loading…"));
        try {
          const task = options.load(request.signal);
          void Promise.resolve(task)
            .then((value) => {
              if (live()) show(() => options.ready(value));
            })
            .catch(fail);
        } catch (error) {
          fail(error);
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
