import type { RuntimeDiagnostic } from "./diagnostics.js";

export interface RuntimeEntry extends RuntimeDiagnostic {
  readonly component: string;
  readonly hint: string;
}

export interface RuntimeInspector {
  /** Use a fixed code label, never user or request data. */
  forComponent(component: string): (event: RuntimeDiagnostic) => void;
  snapshot(): readonly RuntimeEntry[];
  clear(): void;
}

export interface LiveRuntimeInspector extends RuntimeInspector {
  /** Notifications are batched into a microtask. Read the latest state with snapshot(). */
  subscribe(listener: () => void | Promise<void>): () => void;
}

/** Describe where to investigate without exposing a thrown value. */
export function formatRuntimeDiagnostic(event: RuntimeDiagnostic): string {
  switch (event.phase) {
    case "content": return "Check component setup, DOM insertion and mount hooks.";
    case "load": return "Check the loader or lazy import before retrying.";
    case "ready": return "Check the ready view and its child components after loading.";
    case "fallback": return event.boundary === "async"
      ? "Check the pending and error views independently of the loader."
      : "Check the fallback view and its mount hooks.";
    case "cleanup": return event.boundary === "async"
      ? "Check disposal hooks on the outgoing async view."
      : "Check disposal hooks on the fallback before retry.";
  }
}

/** One bounded history per application, with no global listeners or automatic logging. */
export function createRuntimeInspector(limit = 50): LiveRuntimeInspector {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000) {
    throw new RangeError("Inspector limit must be an integer from 1 to 1000");
  }
  const entries: RuntimeEntry[] = [];
  const listeners = new Set<() => void | Promise<void>>();
  let queued = false;
  function changed() {
    if (queued || !listeners.size) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      for (const listener of [...listeners]) {
        if (!listeners.has(listener)) continue;
        try {
          const result = listener();
          if (result) void Promise.resolve(result).catch(() => {});
        } catch { /* A broken display must not interrupt another inspector view. */ }
      }
    });
  }
  return {
    subscribe(listener) {
      const notify = () => listener();
      listeners.add(notify);
      return () => { listeners.delete(notify); };
    },
    forComponent(component) {
      if (typeof component !== "string" || !/^[A-Za-z_$][\w.$-]{0,79}$/.test(component)) {
        throw new TypeError("Use a static component identifier of up to 80 characters");
      }
      return event => {
        const { boundary, phase, attempt } = event;
        const hint = formatRuntimeDiagnostic(event);
        if (entries.length === limit) entries.shift();
        entries.push(Object.freeze({ component, boundary, phase, attempt, hint }));
        changed();
      };
    },
    snapshot: () => Object.freeze(entries.slice()),
    clear() {
      if (!entries.length) return;
      entries.length = 0;
      changed();
    },
  };
}
