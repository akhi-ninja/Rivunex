import { createContext, inject, onDispose, provide, type Component } from "@rivunex/core";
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

export interface BindingEntry {
  readonly component: string;
  readonly name: string;
  readonly current: string;
  readonly previous?: string;
  readonly changes: number;
}

export interface BindingInspector extends LiveRuntimeInspector {
  /** Wrap a display binding once during component setup. */
  trackBinding<T>(component: string, name: string, read: () => T): () => T;
  bindings(): readonly BindingEntry[];
}

export interface ComponentProfile {
  readonly id: number;
  readonly parentId: number | null;
  readonly name: string;
  readonly setupMs: number;
  readonly reads: number;
  readonly unchanged: number;
  readonly readMs: number;
}

export interface ProfilingInspector extends BindingInspector {
  profile<P, R>(name: string, setup: Component<P, R>): Component<P, R>;
  components(): readonly ComponentProfile[];
}

export interface ProfileSample {
  readonly id: number;
  readonly component: string;
  readonly phase: "setup" | "read";
  readonly binding?: string;
  readonly startMs: number;
  readonly durationMs: number;
  readonly slow: boolean;
}

export interface ProfileReport {
  readonly version: 1;
  readonly slowMs: number;
  readonly dropped: number;
  readonly samples: readonly ProfileSample[];
}

export interface TimelineInspector extends ProfilingInspector {
  profileReport(): ProfileReport;
  clearTimeline(): void;
}

function checkLabel(label: string): void {
  if (typeof label !== "string" || !/^[A-Za-z_$][\w.$-]{0,79}$/.test(label)) {
    throw new TypeError("Use a static identifier of up to 80 characters");
  }
}

function preview(value: unknown): string {
  if (typeof value === "string") {
    return JSON.stringify(value.length > 80 ? value.slice(0, 80) + "…" : value);
  }
  if (value == null || typeof value === "boolean" || typeof value === "number") {
    return Object.is(value, -0) ? "-0" : String(value);
  }
  return "[hidden]";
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
export function createRuntimeInspector(limit = 50, slowMs = 16): TimelineInspector {
  if (!Number.isFinite(slowMs) || slowMs < 0) {
    throw new RangeError("Slow threshold must be a finite non-negative number of milliseconds");
  }
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000) {
    throw new RangeError("Inspector limit must be an integer from 1 to 1000");
  }
  // Each inspector has a distinct context, including when two apps share a host.
  const parent = createContext<number | null>(null);
  const profiles = new Map<number, { -readonly [K in keyof ComponentProfile]: ComponentProfile[K] }>();
  let nextId = 0;
  const samples: ProfileSample[] = [];
  let dropped = 0;
  function record(row: ComponentProfile, startMs: number, durationMs: number, binding?: string) {
    if (samples.length === limit) {
      samples.shift();
      dropped++;
    }
    samples.push(Object.freeze({
      id: row.id, component: row.name, phase: binding === undefined ? "setup" : "read",
      binding, startMs, durationMs, slow: durationMs >= slowMs,
    }));
    changed();
  }
  const bindings = new Map<symbol, BindingEntry>();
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
    profileReport: () => Object.freeze({
      version: 1 as const, slowMs, dropped, samples: Object.freeze(samples.slice()),
    }),
    clearTimeline() {
      if (!samples.length) return;
      samples.length = 0;
      dropped = 0;
      changed();
    },
    components: () => Object.freeze([...profiles.values()].map(row => Object.freeze({ ...row }))),
    profile(name, setup) {
      checkLabel(name);
      return props => {
        if (profiles.size >= limit) {
          provide(parent, null);
          return setup(props);
        }
        const id = ++nextId;
        const row = { id, parentId: inject(parent), name, setupMs: 0, reads: 0, unchanged: 0, readMs: 0 };
        provide(parent, id);
        profiles.set(id, row);
        onDispose(() => {
          if (profiles.delete(id)) changed();
        });
        const start = performance.now();
        try {
          const result = setup(props);
          row.setupMs = performance.now() - start;
          record(row, start, row.setupMs);
          return result;
        } catch (error) {
          profiles.delete(id);
          throw error;
        }
      };
    },
    bindings: () => Object.freeze([...bindings.values()]),
    trackBinding(component, name, read) {
      checkLabel(component);
      checkLabel(name);
      const ownerId = inject(parent);
      const key = Symbol();
      let active = true;
      onDispose(() => {
        active = false;
        if (bindings.delete(key)) changed();
      });
      return () => {
        const owner = ownerId === null ? undefined : profiles.get(ownerId);
        const timed = owner?.name === component;
        const start = timed ? performance.now() : 0;
        const value = read();
        const elapsed = timed ? performance.now() - start : 0;
        if (!active) return value;
        const current = preview(value);
        const last = bindings.get(key);
        if (timed) {
          owner.reads++;
          owner.readMs += elapsed;
          if (last?.current === current) owner.unchanged++;
          record(owner, start, elapsed, name);
        }
        if (last?.current !== current) {
          if (!last && bindings.size >= limit) return value;
          bindings.set(key, Object.freeze({
            component, name, current, previous: last?.current,
            changes: last ? last.changes + 1 : 0,
          }));
          changed();
        }
        return value;
      };
    },
    forComponent(component) {
      checkLabel(component);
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
