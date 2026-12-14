import { untrack } from "@rivunex/reactivity";
import type { Store } from "./index.js";

type Summary = Record<string, string | number | boolean | null>;

export interface Inspection<T extends Summary> {
  readonly id: number;
  readonly timestamp: number;
  readonly values: Readonly<T>;
  readonly changed: readonly string[];
}

export interface InspectorOptions<S, T extends Summary> {
  /** Project a flat record of non-sensitive fields. */
  select: (state: Readonly<S>) => T;
  limit?: number;
  onError?: (error: unknown) => void;
}

/** Local, bounded observations of store notifications. No global registration. */
export function inspectStore<S, T extends Summary>(store: Store<S>, options: InspectorOptions<S,T>) {
  const { select, limit = 50, onError } = options;
  if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError("Invalid inspector limit");
  const entries: Inspection<T>[] = [];
  let active = true, paused = false, id = 0;

  function capture() {
    if (!active || paused) return;
    try {
      const selected = untrack(() => select(store.getState()));
      if (!selected || typeof selected !== "object" || Array.isArray(selected))
        throw new TypeError("Expected an inspection record");
      const values = Object.freeze(Object.fromEntries(Object.entries(selected)) as T);
      for (const value of Object.values(values)) {
        if (value !== null && !["string","number","boolean"].includes(typeof value))
          throw new TypeError("Select only scalar inspection values");
      }
      const last = entries.at(-1)?.values;
      const keys = new Set([...Object.keys(last ?? {}), ...Object.keys(values)]);
      const changed = [...keys].filter(key => !last || !Object.hasOwn(last,key) ||
        !Object.hasOwn(values,key) || !Object.is(last[key],values[key]));
      if (last && !changed.length) return;
      entries.push(Object.freeze({
        id: ++id, timestamp: Date.now(), values, changed: Object.freeze(changed)
      }));
      if (entries.length > limit) entries.shift();
    } catch (error) {
      // A failed diagnostic must never break application updates.
      try { onError?.(error); } catch { /* ignore reporting failures */ }
    }
  }
  const stop = store.subscribe(capture);
  capture();
  return {
    entries: (): readonly Inspection<T>[] => entries.slice(),
    pause() { paused = true; },
    resume() {
      if (!active || !paused) return;
      paused = false;
      capture();
    },
    clear() { entries.length = 0; },
    dispose() {
      active = false;
      stop();
      entries.length = 0;
    }
  };
}
