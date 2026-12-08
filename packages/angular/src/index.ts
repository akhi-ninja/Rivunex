import { signal, type Signal, type DestroyRef } from "@angular/core";
import type { Store } from "@rivunex/store";

export interface AngularStoreBinding<T> {
  readonly state: Signal<T>;
  dispose(): void;
}
export function bindRivunexSelector<S,T>(store: Store<S>, selector: (state: Readonly<S>) => T,
  options: { destroyRef?: DestroyRef; equals?: (a:T,b:T)=>boolean } = {}): AngularStoreBinding<T> {
  const state = signal(selector(store.getState()), { equal: options.equals ?? Object.is });
  const stop = store.subscribeSelector(selector, value => state.set(value), options.equals);
  let unregister: (()=>void) | undefined;
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    stop();
    unregister?.();
  };
  if (options.destroyRef) {
    try { unregister = options.destroyRef.onDestroy(dispose); }
    catch (error) { dispose(); throw error; }
  }
  return { state: state.asReadonly(), dispose };
}
export function bindRivunexStore<S>(store: Store<S>, destroyRef?: DestroyRef): AngularStoreBinding<Readonly<S>> {
  return bindRivunexSelector(store, state => state, { destroyRef });
}
