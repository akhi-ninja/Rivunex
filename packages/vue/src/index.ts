import { shallowRef, getCurrentScope, onScopeDispose, type ShallowRef } from "vue";
import type { Store } from "@rivunex/store";

export interface VueStoreBinding<T> {
  readonly state: Readonly<ShallowRef<T>>;
  dispose(): void;
}
export function useRivunexSelector<S,T>(store: Store<S>, selector: (state: Readonly<S>) => T,
  equals: (a:T,b:T)=>boolean = Object.is): VueStoreBinding<T> {
  const state = shallowRef<T>(selector(store.getState()));
  const dispose = store.subscribeSelector(selector, value => { state.value = value; }, equals);
  if (getCurrentScope()) onScopeDispose(dispose);
  return { state, dispose };
}
export function useRivunexStore<S>(store: Store<S>): VueStoreBinding<Readonly<S>> {
  return useRivunexSelector(store, state => state);
}
