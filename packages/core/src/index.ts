import { createScope, onCleanup, untrack, type Scope } from "@rivunex/reactivity";
export { signal, computed, effect, batch, watch, untrack } from "@rivunex/reactivity";
export type { Signal, Computed } from "@rivunex/reactivity";

export type Component<P, R> = (props: Readonly<P>) => R;
export function component<P,R>(setup: Component<P,R>): Component<P,R> { return setup; }
export interface Context<T> {
  readonly key: symbol;
  readonly defaultValue?: T;
  readonly hasDefault: boolean;
}
export function createContext<T>(): Context<T>;
export function createContext<T>(defaultValue: T): Context<T>;
export function createContext<T>(...args: [] | [T]): Context<T> {
  return Object.freeze({key:Symbol("Rivunex context"),defaultValue:args[0],hasDefault:args.length===1});
}
export interface ComponentOwner {
  readonly active: boolean;
  run<T>(fn: () => T): T;
  dispose(): void;
}
interface OwnerState {
  scope: Scope;
  parent?: OwnerState;
  values: Map<symbol, unknown>;
  registering?: MountHook[];
}
const owners = new WeakMap<ComponentOwner,OwnerState>();
let current: OwnerState | undefined;

/** Creates a synchronous component lifetime, optionally inheriting context. */
export function createComponentOwner(parent?: ComponentOwner): ComponentOwner {
  const inherited = parent ? owners.get(parent) : current;
  if (parent && (!inherited || !parent.active)) throw new Error("Invalid parent component owner");
  const scope = inherited ? inherited.scope.run(createScope) : createScope();
  const state: OwnerState = {scope,parent:inherited,values:new Map()};
  const owner: ComponentOwner = {
    get active(){return scope.active;},
    run(fn) {
      return scope.run(() => {
        const previous = current;
        current = state;
        try { return fn(); } finally { current = previous; }
      });
    },
    dispose(){scope.dispose();}
  };
  owners.set(owner,state);
  scope.run(() => onCleanup(() => state.values.clear()));
  return owner;
}
export function provide<T>(context: Context<T>, value: T): void {
  if (!current?.scope.active) throw new Error("provide requires an active component owner");
  current.values.set(context.key,value);
}
export function inject<T>(context: Context<T>): T {
  for (let node=current; node; node=node.parent) {
    if (node.values.has(context.key)) return node.values.get(context.key) as T;
  }
  if (context.hasDefault) return context.defaultValue as T;
  throw new Error("Missing component context");
}
export function onDispose(cleanup: () => void): void {
  if (!current?.scope.active) throw new Error("onDispose requires an active component owner");
  current.scope.run(() => onCleanup(cleanup));
}
type MountHook = () => void | (() => void);

/** Register synchronous work after client attachment. Server rendering never commits. */
export function onMount(hook: MountHook): void {
  if (!current?.scope.active || !current.registering) throw new Error("onMount requires component setup");
  current.registering.push(hook);
}
export interface ComponentInstance<R> {
  /** Renderer entry point. Only the first successful attachment runs hooks. */
  commitMount(): void;
  readonly owner: ComponentOwner;
  readonly output: R;
  dispose(): void;
}
/** Setup runs once, without subscribing the caller to setup reads. */
export function instantiate<P,R>(setup: Component<P,R>,props: Readonly<P>,parent?: ComponentOwner): ComponentInstance<R> {
  const owner = createComponentOwner(parent);
  try {
    const state = owners.get(owner)!;
    const hooks: MountHook[] = [];
    state.registering = hooks;
    const output = owner.run(() => untrack(() => {
      try { return setup(props); } finally { delete state.registering; }
    }));
    if (hooks.length) owner.run(() => onCleanup(() => { hooks.length = 0; }));
    function commitMount(): void {
      if (!owner.active || !hooks.length) return;
      const pending = hooks.splice(0);
      owner.run(() => untrack(() => {
        for (const hook of pending) {
          if (!owner.active) break;
          const cleanup = hook();
          if (typeof cleanup === "function") {
            if (owner.active) onDispose(() => cleanup());
            else cleanup();
          }
        }
      }));
    }
    return {owner,output,commitMount,dispose:()=>owner.dispose()};
  } catch (error) {
    try { owner.dispose(); } catch (cleanup) { throw new AggregateError([error,cleanup],"Component setup and cleanup failed"); }
    throw error;
  }
}

export { createResource, type Resource, type ResourceOptions } from "./resource.js";

export { createForm, type FormField, type FormOptions } from "./form.js";
