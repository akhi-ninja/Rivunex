/** Platform-independent synchronous reactive primitives. */
type Cleanup = () => void;
type Dependency = Set<Observer>;
interface Observer {
  deps: Set<Dependency>;
  active: boolean;
  invalidate(): void;
  run(): void;
}
let current: Observer | undefined;
let owner: Scope | undefined;
let depth = 0;
let flushing = false;
let computing = 0;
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
function notify(dep: Dependency) {
  // Invalidation is synchronous and completes before effects flush.
  for (const observer of [...dep]) if (observer.active) observer.invalidate();
}
function flush() {
  if (depth || flushing) return;
  flushing = true;
  let rounds = 0;
  const errors: unknown[] = [];
  try {
    while (pending.size) {
      if (++rounds > 1000) {
        errors.push(new Error("Reactive update cycle"));
        break;
      }
      const jobs = [...pending];
      pending.clear();
      for (const job of jobs) {
        if (!job.active) continue;
        try { job.run(); } catch (error) { errors.push(error); }
      }
    }
  } finally {
    pending.clear();
    flushing = false;
  }
  if (errors.length === 1) throw errors[0];
  if (errors.length) throw new AggregateError(errors, "Reactive effect errors");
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
    if (computing) throw new Error("Signal writes are not allowed inside computed values");
    if (Object.is(value, next)) return;
    value = next;
    batch(() => notify(dep));
  };
  read.update = fn => read.set(untrack(() => fn(value)));
  return read;
}
export interface Scope {
  readonly active: boolean;
  run<T>(fn: () => T): T;
  dispose(): void;
}
interface InternalScope extends Scope { add(cleanup: Cleanup): Cleanup; }
function register(cleanup: Cleanup): Cleanup {
  return owner ? (owner as InternalScope).add(cleanup) : () => {};
}
/** Creates an explicitly disposable ownership scope, nested under the current scope. */
export function createScope(): Scope {
  let active = true;
  const cleanups = new Set<Cleanup>();
  let unlink: Cleanup = () => {};
  const scope: InternalScope = {
    get active() { return active; },
    add(cleanup) {
      if (!active) throw new Error("Scope is disposed");
      cleanups.add(cleanup);
      return () => { cleanups.delete(cleanup); };
    },
    run(fn) {
      if (!active) throw new Error("Scope is disposed");
      const previous = owner;
      owner = scope;
      try { return fn(); } finally { owner = previous; }
    },
    dispose() {
      if (!active) return;
      active = false;
      unlink();
      const errors: unknown[] = [];
      batch(() => {
        for (const cleanup of [...cleanups].reverse()) {
          try { untrack(cleanup); } catch (error) { errors.push(error); }
        }
        cleanups.clear();
      });
      if (errors.length) throw new AggregateError(errors, "Scope cleanup errors");
    }
  };
  unlink = register(() => scope.dispose());
  return scope;
}
export function onCleanup(cleanup: Cleanup): void {
  if (!owner) throw new Error("onCleanup requires an active scope");
  register(cleanup);
}
/** Runs immediately, then after tracked dependencies change. */
export function effect(fn: () => void | Cleanup): Cleanup {
  if (computing) throw new Error("Effects cannot be created inside computed values");
  let cleanup: void | Cleanup;
  let child: Scope | undefined;
  const effectOwner = owner;
  let unlink: Cleanup = () => {};
  const observer: Observer = {
    deps: new Set(),
    active: true,
    invalidate() { pending.add(observer); },
    run() {
      detach(observer);
      const previous = current;
      const previousOwner = owner;
      current = undefined;
      owner = undefined;
      try {
        if (child) { child.dispose(); child = undefined; }
        if (cleanup) { const old = cleanup; cleanup = undefined; old(); }
        if (!observer.active) return;
        child = createScope();
        current = observer;
        const returned = child.run(fn);
        // The effect can dispose its own scope before its callback returns.
        if (observer.active) cleanup = returned;
        else if (returned) untrack(returned);
      } finally { current = previous; owner = previousOwner; }
    }
  };
  const dispose = () => {
    if (!observer.active) return;
    observer.active = false;
    unlink();
    pending.delete(observer);
    detach(observer);
    try { child?.dispose(); }
    finally {
      child = undefined;
      if (cleanup) { const old = cleanup; cleanup = undefined; untrack(old); }
    }
  };
  if (effectOwner) unlink = (effectOwner as InternalScope).add(dispose);
  try { batch(() => observer.run()); }
  catch (error) { dispose(); throw error; }
  return dispose;
}
export interface Computed<T> {
  (): T;
  dispose(): void;
}
/** Lazy memoized derived state; invalidates downstream readers before effects run. */
export function computed<T>(fn: () => T): Computed<T> {
  let dirty = true;
  let evaluating = false;
  let value: T;
  let unlink: Cleanup = () => {};
  const dep: Dependency = new Set();
  const observer: Observer = {
    deps: new Set(),
    active: true,
    invalidate() {
      if (dirty) return;
      dirty = true;
      notify(dep);
    },
    run() {}
  };
  const read = (() => {
    if (!observer.active) throw new Error("Computed value is disposed");
    if (evaluating) throw new Error("Circular computed dependency");
    track(dep);
    if (dirty) {
      detach(observer);
      const previous = current;
      current = observer;
      evaluating = true;
      computing++;
      dirty = false;
      try { value = fn(); }
      catch (error) { dirty = true; throw error; }
      finally { computing--; evaluating = false; current = previous; }
    }
    return value;
  }) as Computed<T>;
  read.dispose = () => {
    if (!observer.active) return;
    observer.active = false;
    unlink();
    detach(observer);
    for (const subscriber of dep) subscriber.deps.delete(dep);
    dep.clear();
  };
  unlink = register(read.dispose);
  return read;
}
/** Observe a selected value; callback reads do not become dependencies. */
export function watch<T>(
  source: () => T,
  callback: (value: T, previous: T | undefined) => void | Cleanup,
  options: { immediate?: boolean; equals?: (a: T, b: T) => boolean } = {}
): Cleanup {
  let initialized = false;
  let previous: T;
  let cleanup: void | Cleanup;
  const stop = effect(() => {
    const next = source();
    const changed = !initialized || !untrack(() => (options.equals ?? Object.is)(next, previous));
    if (changed) {
      const old = initialized ? previous : undefined;
      const invoke = initialized || options.immediate;
      previous = next;
      initialized = true;
      if (invoke) {
        if (cleanup) { const oldCleanup = cleanup; cleanup = undefined; untrack(oldCleanup); }
        cleanup = untrack(() => callback(next, old));
      }
    }
  });
  const dispose = () => {
    try { stop(); }
    finally { if (cleanup) { const old = cleanup; cleanup = undefined; untrack(old); } }
  };
  // Ensure callback cleanup also happens when the containing scope is disposed.
  const unlink = register(dispose);
  return () => { unlink(); dispose(); };
}
