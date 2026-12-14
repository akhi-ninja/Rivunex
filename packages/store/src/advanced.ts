import { readSnapshot, serializeSnapshot } from "./persistence.js";
import type { Store, StoreUpdate, PersistenceOptions } from "./index.js";

/** Single-store staged synchronous transaction: one commit, no intermediate writes.
 * The callback must only use the supplied draft API, never the source store.
 */
export function transaction<S>(store: Store<S>, run: (draft: {
  getState(): Readonly<S>; setState(update: StoreUpdate<S>): void;
}) => void): void {
  const initial = store.getState();
  let next = initial as S;
  let active = true;
  const check = () => { if (!active) throw new Error("Transaction is closed"); };
  try {
    const result: unknown = run({
      getState() { check(); return next; },
      setState(update) {
        check();
        next = typeof update === "function" ? (update as (s: Readonly<S>) => S)(next) : update;
      }
    });
    if (result && typeof (result as { then?: unknown }).then === "function") {
      // Consume rejection from an accidentally async callback; the draft is closed below.
      void Promise.resolve(result).catch(() => {});
      throw new Error("Transactions must be synchronous");
    }
    if (!Object.is(initial, store.getState())) throw new Error("Store changed during transaction");
  } finally { active = false; }
  if (!Object.is(initial, next)) store.setState(next);
}

export interface History {
  canUndo(): boolean;
  canRedo(): boolean;
  undo(): boolean;
  redo(): boolean;
  clear(): void;
  dispose(): void;
}
/** Bounded reference history; snapshots must be immutable. */
export function createHistory<S>(store: Store<S>, limit = 50): History {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError("Invalid history limit");
  let past: Readonly<S>[] = [], future: Readonly<S>[] = [];
  let current = store.getState(), replaying = false, active = true;
  const push = (stack: Readonly<S>[], state: Readonly<S>) => {
    stack.push(state); if (stack.length > limit) stack.shift();
  };
  const stop = store.subscribe(() => {
    const next = store.getState();
    if (Object.is(next,current)) return;
    if (!replaying) { push(past,current); future = []; }
    current = next;
  });
  const replay = (from: Readonly<S>[], to: Readonly<S>[]) => {
    if (!active || !from.length || replaying) return false;
    const target = from[from.length-1], before = store.getState();
    replaying = true;
    try { store.setState(target as S); }
    finally {
      replaying = false;
      const after = store.getState();
      // Middleware may reject/transform a restored snapshot; invalidate the timeline.
      if (Object.is(after,target)) { from.pop(); push(to,before); }
      else if (!Object.is(after,before)) { past = []; future = []; }
      current = after;
    }
    return Object.is(store.getState(),target);
  };
  return {
    canUndo: () => active && past.length > 0,
    canRedo: () => active && future.length > 0,
    undo: () => replay(past,future),
    redo: () => replay(future,past),
    clear() { past = []; future = []; },
    dispose() { if (active) { active = false; stop(); past = []; future = []; } }
  };
}

export type OptimisticResult<T> = { ok: true; value: T } |
  { ok: false; error: unknown; rolledBack: boolean; conflict: boolean };
/** Roll back only if no intervening store notification occurred. */
export async function optimisticUpdate<S,T>(store: Store<S>, update: StoreUpdate<S>,
  request: () => Promise<T>): Promise<OptimisticResult<T>> {
  const before = store.getState();
  store.setState(update);
  const applied = store.getState();
  let changed = false;
  const stop = store.subscribe(() => { changed = true; });
  try {
    try { return { ok: true, value: await request() }; }
    catch (error) {
      if (changed || !Object.is(store.getState(),applied))
        return { ok: false, error, rolledBack: false, conflict: true };
      if (Object.is(before,applied)) return { ok: false, error, rolledBack: false, conflict: false };
      store.setState(before as S);
      const restored = Object.is(store.getState(),before);
      return { ok: false, error, rolledBack: restored, conflict: !restored };
    }
  } finally { stop(); }
}

export interface StoreRegistry {
  register<S>(key: string, store: Store<S>): () => void;
  snapshot(): Record<string, unknown>;
  restore(data: Record<string, unknown>, decoders: Record<string, (value: unknown) => unknown>): void;
  dispose(): void;
}
/** Request-local registry; owns registrations, not the stores themselves. */
export function createStoreRegistry(): StoreRegistry {
  const entries = new Map<string, { read: () => unknown; write: (v: unknown) => void }>();
  return {
    register<S>(key: string, store: Store<S>) {
      if (entries.has(key)) throw new Error("Duplicate store key: " + key);
      const entry = { read: () => store.getState(), write: (v: unknown) => store.setState(() => v as S) };
      entries.set(key,entry);
      return () => { if (entries.get(key) === entry) entries.delete(key); };
    },
    snapshot() { return Object.fromEntries([...entries].map(([key,entry]) => [key,entry.read()])); },
    restore(data,decoders) {
      const staged: [ (v: unknown) => void, unknown ][] = [];
      for (const [key,entry] of entries) {
        if (!Object.hasOwn(data,key)) continue;
        if (!Object.hasOwn(decoders,key)) throw new Error("Missing decoder: " + key);
        staged.push([entry.write,decoders[key](data[key])]);
      }
      // Validate all entries first. Commits are sequential, not atomic across stores.
      for (const [write,value] of staged) write(value);
    },
    dispose() { entries.clear(); }
  };
}

export interface AsyncStorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}
export interface AsyncPersistenceOptions<S> extends Omit<PersistenceOptions<S>, "storage" | "onError"> {
  storage: AsyncStorageAdapter;
  onError: (error: unknown) => void;
}
/** Attaches immediately; skips hydration if local state changes before the read completes.
 * Writes are serialized. dispose stops new writes; flush waits for queued work.
 */
export function persistStoreAsync<S>(store: Store<S>, options: AsyncPersistenceOptions<S>): {
  ready: Promise<void>; flush(): Promise<void>; dispose(): void;
} {
  let active = true, changed = false, hydrating = false;
  let last: string | undefined;
  let queue: Promise<void> = Promise.resolve();
  const report = (error: unknown) => { options.onError(error); };
  const stop = store.subscribe(() => {
    if (!active || hydrating) return;
    changed = true;
    let serialized: string;
    try {
      const state = store.getState();
      serialized = serializeSnapshot(options.version, options.encode ? options.encode(state) : state);
    } catch (error) { report(error); return; }
    queue = queue.then(async () => {
      // Compare at execution time so a failed write can be retried by a queued duplicate.
      if (options.deduplicate && serialized === last) return;
      await options.storage.setItem(options.key,serialized);
      if (options.deduplicate) last = serialized;
    }).catch(report);
  });
  const ready = (async () => {
    try {
      const raw = await options.storage.getItem(options.key);
      if (!active || changed || raw === null) return;
      const next = readSnapshot(raw,options.decode);
      if (!active || changed) return;
      hydrating = true;
      try {
        store.setState(next);
        if (options.deduplicate) last = raw;
      } finally { hydrating = false; }
    } catch (error) { report(error); }
  })();
  return {
    ready,
    async flush() { await ready; let observed; do { observed = queue; await observed; } while (observed !== queue); },
    dispose() { active = false; stop(); }
  };
}
