// Keep this application valid against the tagged 0.1.0-alpha.1 public declarations.
import { createComponentOwner, instantiate, signal, type ComponentInstance, type Signal } from "@rivunex/core";
import { createRouter, type Router } from "@rivunex/router";
import { prefetchViews } from "@rivunex/router/dom";
import { createStore } from "@rivunex/store";
import { element, mount, text, type DOMMount } from "@rivunex/runtime-dom";
import { hydrate, text as hydrateText } from "@rivunex/hydration";
import { renderToStream, text as serverText } from "@rivunex/runtime-server";

export function adapter<R>(output: R): ComponentInstance<R> {
  const owner = createComponentOwner();
  return { owner, output, dispose: () => owner.dispose() };
}

export function routerAdapter(): Router {
  const { match, href, state, pending, query, navigate, replace, start, dispose } =
    createRouter({ routes: [{ path: "/", name: "home" }] });
  return { match, href, state, pending, query, navigate, replace, start, dispose };
}

export function legacyApp(parent: Element) {
  const count: Signal<number> = signal(0);
  const store = createStore(() => ({ count: 0 }));
  const unsubscribe = store.subscribeSelector(s => s.count, value => count.set(value));
  const page = (): DOMMount => element("p", {}, [text(count)]);
  const instance: ComponentInstance<DOMMount> = instantiate(page, {});
  instance.dispose();
  const stop = mount(parent, page, {});
  return () => { stop(); unsubscribe(); store.destroy(); };
}

export const preload = (router: Router): Promise<void> => prefetchViews(router, "/", {
  home: { load: async () => () => text("home") }
});
export const stream = (): ReadableStream<Uint8Array> => renderToStream(() => serverText("hi"), {});
export const attach = (parent: Element): (() => void) => hydrate(parent, () => hydrateText("hi"), {});
