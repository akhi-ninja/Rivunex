/** Platform-independent synchronous reactive primitives. */
type Cleanup = () => void;
type Dependency = Set<Observer>;
interface Lifetime { active: boolean; cleanups?: Set<Cleanup>; }
interface Observer extends Lifetime {
  deps: Set<Dependency>;
  invalidate(): void;
  run(): void;
}
let current: Observer | undefined;
let owner: Lifetime | undefined;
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
  // Invalidation only marks computed values dirty and queues effects.
  // Subscription changes run later in flush(), so this set stays stable.
  for (const observer of dep) if (observer.active) observer.invalidate();
}
function flush() {
  if (depth || flushing || !pending.size) return;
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
      // Keep waiting jobs in the set so earlier writers cannot queue them twice.
      // Once a job starts, another invalidation must schedule a new round.
      for (const job of jobs) {
        if (!pending.delete(job) || !job.active) continue;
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
  let result: T;
  try { result = fn(); }
  catch (bodyError) {
    depth--;
    try { flush(); }
    catch (flushError) {
      throw new AggregateError([bodyError, flushError], "Batch and reactive flush failed");
    }
    throw bodyError;
  }
  depth--;
  flush();
  return result;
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
    if (dep.size) batch(() => notify(dep));
  };
  read.update = fn => read.set(untrack(() => fn(value)));
  return read;
}
export interface Scope {
  readonly active: boolean;
  run<T>(fn: () => T): T;
  dispose(): void;
}
function register(cleanup: Cleanup): Cleanup {
  if (!owner) return () => {};
  if (!owner.active) throw new Error("Scope is disposed");
  const entries = owner.cleanups ??= new Set<Cleanup>();
  entries.add(cleanup);
  return () => { entries.delete(cleanup); };
}
function release(lifetime: Lifetime): void {
  const entries = lifetime.cleanups;
  if (!entries?.size) return;
  // Detach before calling user code. Unlink handles belong to this run only.
  lifetime.cleanups = undefined;
  const errors: unknown[] = [];
  batch(() => {
    for (const cleanup of [...entries].reverse()) {
      try { untrack(cleanup); } catch (error) { errors.push(error); }
    }
    entries.clear();
    if (errors.length) throw new AggregateError(errors, "Scope cleanup errors");
  });
}
/** Creates an explicitly disposable ownership scope, nested under the current scope. */
export function createScope(): Scope {
  const lifetime: Lifetime = {active:true};
  function dispose() {
    if (!lifetime.active) return;
    lifetime.active = false;
    unlink();
    release(lifetime);
  }
  const unlink = register(dispose);
  return {
    get active() { return lifetime.active; },
    run(fn) {
      if (!lifetime.active) throw new Error("Scope is disposed");
      const previous = owner;
      owner = lifetime;
      try { return fn(); } finally { owner = previous; }
    },
    dispose
  };
}
export function onCleanup(cleanup: Cleanup): void {
  if (!owner) throw new Error("onCleanup requires an active scope");
  register(cleanup);
}
/** Runs immediately, then after tracked dependencies change. */
export function effect(fn: () => void | Cleanup): Cleanup {
  if (computing) throw new Error("Effects cannot be created inside computed values");
  let cleanup: void | Cleanup;
  function releaseRun(): void {
    const previousCleanup = cleanup;
    cleanup = undefined;
    try { release(observer); }
    catch (childError) {
      try { if (previousCleanup) untrack(previousCleanup); }
      catch (cleanupError) {
        throw new AggregateError([childError, cleanupError], "Effect cleanup failed");
      }
      throw childError;
    }
    if (previousCleanup) untrack(previousCleanup);
  }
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
        try { releaseRun(); }
        catch (error) { dispose(); throw error; }
        if (!observer.active) return;
        // The observer owns nested work directly, without a scope per run.
        owner = observer;
        current = observer;
        const returned = fn();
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
    releaseRun();
  };
  const unlink = register(dispose);
  try { batch(() => observer.run()); }
  catch (error) {
    try { dispose(); }
    catch (cleanupError) { throw new AggregateError([error, cleanupError], "Effect setup and cleanup failed"); }
    throw error;
  }
  return dispose;
}
export interface Computed<T> {
  (): T;
  dispose(): void;
}
/** Lazy memoized derived state; invalidates downstream readers before effects run. */
export function computed<T>(fn: () => T): Computed<T> {
  // Failed reads are retryable, but must still propagate the next invalidation.
  let status: "dirty" | "clean" | "failed" = "dirty";
  let evaluating = false;
  let value: T;
  let unlink: Cleanup = () => {};
  const dep: Dependency = new Set();
  const observer: Observer = {
    deps: new Set(),
    active: true,
    invalidate() {
      if (status === "dirty") return;
      status = "dirty";
      notify(dep);
    },
    run() {}
  };
  const read = (() => {
    if (!observer.active) throw new Error("Computed value is disposed");
    if (evaluating) throw new Error("Circular computed dependency");
    track(dep);
    if (status !== "clean") {
      detach(observer);
      const previous = current;
      current = observer;
      evaluating = true;
      computing++;
      status = "clean";
      try { value = fn(); }
      catch (error) { status = "failed"; throw error; }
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
  let stopped = false;
  let stopEffect: Cleanup | undefined;
  function release(): void {
    const old = cleanup;
    cleanup = undefined;
    if (old) untrack(old);
  }
  function dispose(): void {
    if (stopped) return;
    stopped = true;
    unlink();
    try { stopEffect?.(); }
    finally { release(); }
  }
  // Immediate callbacks can dispose their own scope before effect() returns.
  const unlink = register(dispose);
  try {
    stopEffect = effect(() => {
      const next = source();
      if (stopped || (initialized && untrack(() => (options.equals ?? Object.is)(next, previous)))) return;
      const old = initialized ? previous : undefined;
      const invoke = initialized || options.immediate;
      previous = next;
      initialized = true;
      if (!invoke) return;
      release();
      if (stopped) return;
      cleanup = untrack(() => callback(next, old));
      if (stopped) release();
    });
  } catch (error) {
    try { dispose(); }
    catch (cleanupError) { throw new AggregateError([error, cleanupError], "Watch setup and cleanup failed"); }
    throw error;
  }
  return dispose;
}
