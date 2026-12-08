/** Platform-independent synchronous reactive primitives. */
type Cleanup = () => void;
type Dependency = Set<Observer>;
interface Observer {
  deps: Set<Dependency>;
  active: boolean;
  run(): void;
}
let current: Observer | undefined;
let depth = 0;
let flushing = false;
const pending = new Set<Observer>();
function detach(observer: Observer) {
  for (const dep of observer.deps) dep.delete(observer);
  observer.deps.clear();
}
function track(dep: Dependency) {
  if (current?.active) {
    dep.add(current);
    current.deps.add(dep);
  }
}
function flush() {
  if (depth || flushing) return;
  flushing = true;
  let rounds = 0;
  try {
    while (pending.size) {
      if (++rounds > 1000) throw new Error("Reactive update cycle");
      const jobs = [...pending];
      pending.clear();
      for (const job of jobs) if (job.active) job.run();
    }
  } finally {
    pending.clear();
    flushing = false;
  }
}
export function batch<T>(fn: () => T): T {
  depth++;
  try { return fn(); }
  finally { depth--; flush(); }
}
export function untrack<T>(fn: () => T): T {
  const previous = current;
  current = undefined;
  try { return fn(); }
  finally { current = previous; }
}
export interface Signal<T> {
  (): T;
  set(value: T): void;
  update(fn: (previous: T) => T): void;
}
export function signal<T>(initial: T): Signal<T> {
  let value = initial;
  const dep: Dependency = new Set();
  const read = (() => { track(dep); return value; }) as Signal<T>;
  read.set = next => {
    if (Object.is(value, next)) return;
    value = next;
    for (const observer of dep) pending.add(observer);
    flush();
  };
  read.update = fn => read.set(untrack(() => fn(value)));
  return read;
}
/** Runs immediately, then after tracked signals change. Returns a disposer. */
export function effect(fn: () => void | Cleanup): Cleanup {
  let cleanup: void | Cleanup;
  const observer: Observer = {
    deps: new Set(),
    active: true,
    run() {
      detach(observer);
      const previous = current;
      current = observer;
      try {
        if (cleanup) { const old = cleanup; cleanup = undefined; untrack(old); }
        cleanup = fn();
      } finally { current = previous; }
    }
  };
  const dispose = () => {
    if (!observer.active) return;
    observer.active = false;
    pending.delete(observer);
    detach(observer);
    if (cleanup) { const old = cleanup; cleanup = undefined; untrack(old); }
  };
  try { batch(() => observer.run()); }
  catch (error) { dispose(); throw error; }
  return dispose;
}
/** Initial derived-read API; evaluates on read, without memoization. */
export function computed<T>(fn: () => T): () => T {
  return () => fn();
}
