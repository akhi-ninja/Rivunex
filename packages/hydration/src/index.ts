import { instantiate, createComponentOwner, effect, onDispose, type Component, type ComponentOwner, type ComponentInstance } from "@rivunex/core";
import { setDOMProperty, type ElementOptions } from "@rivunex/runtime-dom";

/** A forward-only cursor over existing server nodes. No virtual tree or DOM cloning. */
interface Cursor { parent: Element | DocumentFragment; next: Node | null; }
export type HydrationMount = (cursor: Cursor, owner: ComponentOwner) => void;
export class HydrationMismatch extends Error {
  constructor(message: string) { super(message); this.name = "HydrationMismatch"; }
}
function take(cursor: Cursor): Node {
  const node = cursor.next;
  if (!node) throw new HydrationMismatch("Missing server node");
  cursor.next = node.nextSibling;
  return node;
}
function marker(cursor: Cursor, expected: string): void {
  const node = take(cursor);
  if (node.nodeType !== 8 || node.nodeValue !== expected) throw new HydrationMismatch("Expected marker: " + expected);
}
function complete(cursor: Cursor): void {
  if (cursor.next) throw new HydrationMismatch("Unexpected extra server node");
}
/** Text markers separate adjacent and empty text values after HTML parsing. */
export function text(value: string | number | (() => string | number | null | undefined)): HydrationMount {
  return (cursor, owner) => {
    marker(cursor, "rv:t");
    const read = () => String((typeof value === "function" ? value() : value) ?? "");
    const expected = read();
    let node: Text;
    if (cursor.next?.nodeType === 3) {
      node = take(cursor) as Text;
      if (node.data !== expected) throw new HydrationMismatch("Text differs");
    } else {
      if (expected !== "") throw new HydrationMismatch("Missing text");
      node = cursor.parent.ownerDocument!.createTextNode("");
      cursor.parent.insertBefore(node, cursor.next);
      owner.run(() => onDispose(() => node.remove()));
    }
    marker(cursor, "/rv:t");
    if (typeof value === "function") owner.run(() => effect(() => { const next = read(); if (node.data !== next) node.data = next; }));
  };
}
export function fragment(children: readonly HydrationMount[]): HydrationMount {
  return (cursor, owner) => { for (const child of children) child(cursor, owner); };
}
const svg = "http://www.w3.org/2000/svg";
const html = "http://www.w3.org/1999/xhtml";
const blocked = new Set(["script","iframe","object","embed","base","link","meta","style","plaintext","xmp","noscript","textarea","title","select","option","template"]);
export function element(tag: string, options: ElementOptions = {}, children: readonly HydrationMount[] = []): HydrationMount {
  return (cursor, owner) => {
    const node = take(cursor);
    const inherited = cursor.parent.nodeType === 1 && (cursor.parent as Element).namespaceURI === svg && (cursor.parent as Element).localName !== "foreignObject";
    const ns = options.namespace === "svg" || inherited || tag === "svg" ? svg : html;
    if (blocked.has(tag.toLowerCase()) || node.nodeType !== 1 || (node as Element).namespaceURI !== ns ||
      (node as Element).localName !== (ns === html ? tag.toLowerCase() : tag)) throw new HydrationMismatch("Expected element: " + tag);
    const el = node as Element;
    const owned = createComponentOwner(owner);
    owned.run(() => {
      // Validate static/initial reactive attributes against a detached same-type node.
      // Live form values are deliberately not overwritten during initial attachment.
      const probe = el.ownerDocument.createElementNS(ns, tag);
      const dynamic = options.bindings ?? {};
      const attrs = new Map(Object.entries(options.attrs ?? {}));
      for (const [name, read] of Object.entries(dynamic)) attrs.set(name, read());
      for (const [name, val] of attrs) {
        setDOMProperty(probe, name, val);
        const attr = name === "className" ? "class" : name === "htmlFor" ? "for" : name === "readOnly" ? "readonly" : name;
        if (["value","checked","selected","disabled","multiple","readOnly","indeterminate"].includes(name) && name in probe) {
          if (name === "value" || name === "checked") continue;
          if (!Object.is(Reflect.get(probe,name),Reflect.get(el,name))) throw new HydrationMismatch("Property differs: " + name);
        } else if (probe.getAttribute(attr) !== el.getAttribute(attr)) throw new HydrationMismatch("Attribute differs: " + name);
      }
      if (Object.keys(options.styles ?? {}).length) throw new HydrationMismatch("Style bindings are not supported during hydration");
      const inner: Cursor = { parent: el, next: el.firstChild };
      for (const mount of children) mount(inner, owned);
      complete(inner);
      for (const [name, read] of Object.entries(dynamic)) {
        let initial = true;
        effect(() => { const next = read(); if (initial) { initial = false; return; } setDOMProperty(el,name,next); });
      }
      for (const [event, handler] of Object.entries(options.events ?? {})) {
        el.addEventListener(event,handler);
        onDispose(() => el.removeEventListener(event,handler));
      }
    });
  };
}
export function child<P>(setup: Component<P, HydrationMount>, props: Readonly<P>): HydrationMount {
  return (cursor, owner) => {
    const instance = instantiate(setup, props, owner);
    instance.owner.run(() => instance.output(cursor,instance.owner));
  };
}
/** Initial subset intentionally rejects dynamic structural boundaries. */
export function when(_condition: () => boolean, _yes: HydrationMount, _no?: HydrationMount): HydrationMount {
  return () => { throw new HydrationMismatch("Conditional hydration is not supported yet"); };
}
export function each<T,K>(_read: () => readonly T[], _key: (item:T)=>K, _render:(item:()=>T,index:()=>number)=>HydrationMount): HydrationMount {
  return () => { throw new HydrationMismatch("List hydration is not supported yet"); };
}
const active = new WeakSet<Element | DocumentFragment>();
/** Strict attachment: preserve server DOM on failure and detach all owned listeners/effects. */
export function hydrate<P>(parent: Element | DocumentFragment, setup: Component<P,HydrationMount>, props: Readonly<P>): () => void {
  if (active.has(parent)) throw new Error("Root is already hydrated");
  active.add(parent);
  let instance: ComponentInstance<HydrationMount> | undefined;
  try {
    const attached = instantiate(setup,props);
    instance = attached;
    const cursor: Cursor = {parent,next:parent.firstChild};
    marker(cursor,"rv:root:1");
    attached.owner.run(() => attached.output(cursor,attached.owner));
    marker(cursor,"/rv:root:1");
    complete(cursor);
  } catch (error) {
    active.delete(parent);
    try { instance?.dispose(); } catch (cleanup) { throw new AggregateError([error,cleanup],"Hydration and cleanup failed"); }
    throw error;
  }
  const owned = instance;
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    try { owned.dispose(); } finally { active.delete(parent); }
  };
}
/** Validate server state before passing it to component setup. */
export function readState<T>(node: HTMLScriptElement, decode: (value:unknown)=>T): T {
  if (node.type !== "application/json") throw new TypeError("Expected JSON script data");
  return decode(JSON.parse(node.textContent ?? ""));
}
