import { useMemo, useSyncExternalStore } from "react";
import type { Store } from "@rivunex/store";

/** Stable snapshot hook; provide a matching initial server snapshot for SSR. */
export function useRivunexStore<S>(store: Store<S>, getServerSnapshot?: () => Readonly<S>): Readonly<S> {
  return useSyncExternalStore(store.subscribe, store.getState, getServerSnapshot ?? store.getState);
}

/** Select a value using Object.is or custom equality; selector must be pure. */
export function useRivunexSelector<S,T>(
  store: Store<S>, selector: (state: Readonly<S>) => T,
  equals: (a:T,b:T)=>boolean = Object.is,
  getServerSnapshot?: () => Readonly<S>
): T {
  const readers = useMemo(() => {
    let initialized = false;
    let previousState: Readonly<S>;
    let previousValue: T;
    const read = (state: Readonly<S>): T => {
      if (initialized && Object.is(state, previousState)) return previousValue;
      const next = selector(state);
      if (!initialized || !equals(previousValue, next)) previousValue = next;
      previousState = state;
      initialized = true;
      return previousValue;
    };
    return {
      client: () => read(store.getState()),
      server: () => read((getServerSnapshot ?? store.getState)())
    };
  }, [store, selector, equals, getServerSnapshot]);
  return useSyncExternalStore(store.subscribe, readers.client, readers.server);
}
