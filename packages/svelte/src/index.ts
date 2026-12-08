import type { Readable } from "svelte/store";
import type { Store } from "@rivunex/store";

/** Implements Svelte's readable-store contract without owning the source store. */
export function toReadable<S,T>(store: Store<S>, selector: (state: Readonly<S>) => T,
  equals: (a:T,b:T)=>boolean = Object.is): Readable<T> {
  return {
    subscribe(run) {
      const stop = store.subscribeSelector(selector, value => run(value), equals);
      try { run(selector(store.getState())); } catch (error) { stop(); throw error; }
      return stop;
    }
  };
}
export function toStore<S>(store: Store<S>): Readable<Readonly<S>> {
  return toReadable(store, state => state);
}
