import { readSnapshot, serializeSnapshot } from "./persistence.js";
import { signal, computed, untrack, batch, type Computed } from "@rivunex/reactivity";

export type Listener = () => void;
export type StoreUpdate<S> = S | ((previous: Readonly<S>) => S);
export interface Store<S> {
  getState(): Readonly<S>;
  setState(update: StoreUpdate<S>): void;
  subscribe(listener: Listener): () => void;
  select<T>(selector: (state: Readonly<S>) => T): Computed<T>;
  subscribeSelector<T>(selector: (state: Readonly<S>) => T,
    listener: (value: T, previous: T) => void,
    equals?: (a: T, b: T) => boolean): () => void;
  reset(): void;
  destroy(): void;
}
export interface UpdateContext<S> {
  previous: Readonly<S>;
  next: S;
}
export type Middleware<S> = (context: UpdateContext<S>) => S;
export interface StoreOptions<S> {
  middleware?: readonly Middleware<S>[];
}
export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export interface PersistenceOptions<S> {
  /** Skip consecutive identical successful writes for an exclusively owned key. */
  deduplicate?: boolean;
  key: string;
  storage: StorageAdapter;
  version: number;
  /** Must validate persisted input before returning state. */
  decode: (data: unknown, version: number) => S;
  encode?: (state: Readonly<S>) => unknown;
  onError?: (error: unknown) => void;
}

/**
 * Immutable snapshot store. Callers must not mutate snapshots or objects
 * supplied to setState. Use a fresh initial-state factory per request.
 */
export function createStore<S>(initial: () => S, options: StoreOptions<S> = {}): Store<S> {
  const state = signal(initial());
  const listeners = new Set<Listener>();
  const selections = new Set<Computed<unknown>>();
  let active = true;
  let updating = false;
  let notifying = false;
  let queued = false;
  function check() { if (!active) throw new Error("Store is destroyed"); }
  function notify() {
    queued = true;
    if (notifying) return;
    notifying = true;
    const errors: unknown[] = [];
    let rounds = 0;
    try {
      while (queued && active) {
        if (++rounds > 1000) { errors.push(new Error("Store notification cycle")); break; }
        queued = false;
        for (const listener of [...listeners]) {
          if (!active || !listeners.has(listener)) continue;
          try { untrack(listener); } catch (error) { errors.push(error); }
        }
      }
    } finally { notifying = false; queued = false; }
    if (errors.length) throw new AggregateError(errors, "Store listener errors");
  }
  const store: Store<S> = {
    getState() { check(); return state(); },
    setState(update) {
      check();
      if (updating) throw new Error("Reentrant update during store middleware");
      let changed = false;
      updating = true;
      try {
        const previous = untrack(state);
        let next = typeof update === "function"
          ? untrack(() => (update as (s: Readonly<S>) => S)(previous))
          : update;
        for (const middleware of options.middleware ?? []) {
          const proposed = next;
          next = untrack(() => middleware({ previous, next: proposed }));
        }
        check();
        if (!Object.is(previous, next)) {
          // Effects flush after the mutation guard has been released.
          batch(() => {
            try { state.set(next); changed = true; }
            finally { updating = false; }
          });
        }
      } finally {
        updating = false;
        if (changed) notify();
      }
    },
    subscribe(listener) {
      check();
      // Independent subscriptions even when the same callback is supplied twice.
      const entry = () => listener();
      listeners.add(entry);
      return () => { listeners.delete(entry); };
    },
    select(selector) {
      check();
      const selected = computed(() => selector(store.getState()));
      const dispose = selected.dispose;
      selected.dispose = () => { selections.delete(selected as Computed<unknown>); dispose(); };
      selections.add(selected as Computed<unknown>);
      return selected;
    },
    subscribeSelector(selector, listener, equals = Object.is) {
      check();
      let previous = untrack(() => selector(store.getState()));
      return store.subscribe(() => {
        const next = selector(store.getState());
        if (!equals(next, previous)) {
          const old = previous;
          previous = next;
          listener(next, old);
        }
      });
    },
    reset() { store.setState(initial()); },
    destroy() {
      if (!active) return;
      active = false;
      listeners.clear();
      for (const selection of selections) selection.dispose();
      selections.clear();
    }
  };
  return store;
}

/** A definition is a factory, not a global singleton. */
export function defineStore<S, A>(
  initial: () => S,
  actions: (store: Store<S>) => A,
  options?: StoreOptions<S>
): () => Store<S> & { actions: A } {
  return () => {
    const store = createStore(initial, options);
    try { return Object.assign(store, { actions: actions(store) }); }
    catch (error) { store.destroy(); throw error; }
  };
}

/** Opt-in synchronous persistence; returns a function that stops writes. */
export function persistStore<S>(store: Store<S>, options: PersistenceOptions<S>): () => void {
  let last: string | undefined;
  const { key, storage, version, decode, encode, onError } = options;
  try {
    const raw = storage.getItem(key);
    if (raw !== null) {
      store.setState(readSnapshot(raw,decode));
      if (options.deduplicate) last = raw;
    }
  } catch (error) { if (onError) onError(error); else throw error; }
  return store.subscribe(() => {
    try {
      const state = store.getState();
      const serialized = serializeSnapshot(version, encode ? encode(state) : state);
      if (options.deduplicate && serialized === last) return;
      storage.setItem(key, serialized);
      if (options.deduplicate) last = serialized;
    } catch (error) { if (onError) onError(error); else throw error; }
  });
}

export { createHistory, transaction, optimisticUpdate, createStoreRegistry, persistStoreAsync } from "./advanced.js";
export type { History, AsyncStorageAdapter, AsyncPersistenceOptions, StoreRegistry, OptimisticResult } from "./advanced.js";

export { inspectStore } from "./inspect.js";
export type { Inspection, InspectorOptions } from "./inspect.js";
