import {locate,reportDiagnostic,type Trace,type HydrationDiagnostic} from "./diagnostics.js";
export {formatHydrationDiagnostic,type HydrationDiagnostic} from "./diagnostics.js";
import { instantiate, createComponentOwner, effect, onDispose, signal, untrack, batch, type Component, type ComponentOwner, type MountableComponentInstance } from "@rivunex/core";
import { reconcileKeyedRanges, attachRef, setDOMProperty, type ElementOptions } from "@rivunex/runtime-dom";

/** A forward-only cursor over existing server nodes. No virtual tree or DOM cloning. */
interface Cursor { trace?: Trace; parent: Element | DocumentFragment; next: Node | null; creating?: boolean; pending?: Array<() => void>; }
export type HydrationMount = (cursor: Cursor, owner: ComponentOwner) => void;
export class HydrationMismatch extends Error {
  constructor(message: string) { super(message); this.name = "HydrationMismatch"; }
}
function mismatch(cursor:Cursor,reason:HydrationDiagnostic["reason"],message:string,node:Node|null=cursor.next):never {
  const error=new HydrationMismatch(message);
  const trace=cursor.trace;
  if(trace){
    trace.error=error;
    trace.reason=reason;
    trace.path=locate(trace.root,cursor.parent,node);
  }
  throw error;
}
function take(cursor: Cursor): Node {
  const node = cursor.next;
  if (!node) mismatch(cursor,"missing-node","Missing server node");
  cursor.next = node.nextSibling;
  return node;
}
function marker(cursor: Cursor, expected: string): Comment {
  const node = take(cursor);
  if (node.nodeType !== 8 || node.nodeValue !== expected) mismatch(cursor,"marker","Expected marker: " + expected,node);
  return node as Comment;
}
function complete(cursor: Cursor): void {
  if (cursor.next) mismatch(cursor,"extra-node","Unexpected extra server node");
}
/** Text markers separate adjacent and empty text values after HTML parsing. */
export function text(value: string | number | (() => string | number | null | undefined)): HydrationMount {
  return (cursor, owner) => {
    const read = () => String((typeof value === "function" ? value() : value) ?? "");
    const expected = read();
    if(cursor.creating){
      const doc=cursor.parent.ownerDocument!;
      cursor.parent.insertBefore(doc.createComment("rv:t"),cursor.next);
      const node=doc.createTextNode(expected);
      cursor.parent.insertBefore(node,cursor.next);
      cursor.parent.insertBefore(doc.createComment("/rv:t"),cursor.next);
      if(typeof value==="function")owner.run(()=>effect(()=>{node.data=read();}));
      return;
    }
    marker(cursor, "rv:t");
    let node: Text;
    if (cursor.next?.nodeType === 3) {
      node = take(cursor) as Text;
      if (node.data !== expected) mismatch(cursor,"text","Text differs",node);
    } else {
      if (expected !== "") mismatch(cursor,"text","Missing text");
      node = cursor.parent.ownerDocument!.createTextNode("");
      cursor.parent.insertBefore(node, cursor.next);
      owner.run(() => onDispose(() => node.remove()));
    }
    marker(cursor, "/rv:t");
    if (typeof value === "function") owner.run(() => effect(() => { const next = read(); if (node.data !== next) node.data = next; }));
  };
}
/** Render a component's children without converting mount instructions to text. */
export function slot(value: HydrationMount | string | number | null | undefined): HydrationMount {
  if (typeof value === "function") return value;
  return value == null ? fragment([]) : text(value);
}

export function fragment(children: readonly HydrationMount[]): HydrationMount {
  return (cursor, owner) => { for (const child of children) child(cursor, owner); };
}
function commitRef(cursor:Cursor, owner:ComponentOwner, el:Element, ref:ElementOptions["ref"]):void {
  if(ref==null)return;
  const attach=()=>attachRef(owner,el,ref);
  if(cursor.pending)cursor.pending.push(attach);
  else attach();
}
const svg = "http://www.w3.org/2000/svg";
const html = "http://www.w3.org/1999/xhtml";
const blocked = new Set(["script","iframe","object","embed","base","link","meta","style","plaintext","xmp","noscript","textarea","title","select","option","template"]);
export function element(tag: string, options: ElementOptions = {}, children: readonly HydrationMount[] = []): HydrationMount {
  return (cursor, owner) => {
    const inherited = cursor.parent.nodeType === 1 && (cursor.parent as Element).namespaceURI === svg && (cursor.parent as Element).localName !== "foreignObject";
    const ns = options.namespace === "svg" || inherited || tag === "svg" ? svg : html;
    if(blocked.has(tag.toLowerCase())||!/^[a-zA-Z][a-zA-Z0-9-]*$/.test(tag))mismatch(cursor,"unsupported","Unsupported element: "+tag);
    if(cursor.creating){
      const el=cursor.parent.ownerDocument!.createElementNS(ns,tag);
      const owned=createComponentOwner(owner);
      owned.run(()=>{
        if(Object.keys(options.styles??{}).length)mismatch(cursor,"unsupported","Style bindings are not supported during hydration",el);
        for(const [name,value] of Object.entries(options.attrs??{}))setDOMProperty(el,name,value);
        for(const [name,read] of Object.entries(options.bindings??{}))effect(()=>setDOMProperty(el,name,read()));
        for(const [event,handler] of Object.entries(options.events??{})){el.addEventListener(event,handler);onDispose(()=>el.removeEventListener(event,handler));}
        cursor.parent.insertBefore(el,cursor.next);
        for(const mount of children)mount({parent:el,next:null,creating:true,pending:cursor.pending},owned);
        commitRef(cursor,owned,el,options.ref);
      });
      return;
    }
    const node=take(cursor);
    if (node.nodeType !== 1 || (node as Element).namespaceURI !== ns ||
      (node as Element).localName !== (ns === html ? tag.toLowerCase() : tag)) mismatch(cursor,"element","Expected element: " + tag,node);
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
          if (!Object.is(Reflect.get(probe,name),Reflect.get(el,name))) mismatch(cursor,"property","Property differs: " + name,el);
        } else if (probe.getAttribute(attr) !== el.getAttribute(attr)) mismatch(cursor,"attribute","Attribute differs: " + name,el);
      }
      if (Object.keys(options.styles ?? {}).length) mismatch(cursor,"unsupported","Style bindings are not supported during hydration",el);
      const inner: Cursor = { trace:cursor.trace, parent: el, next: el.firstChild, pending: cursor.pending };
      for (const mount of children) mount(inner, owned);
      complete(inner);
      commitRef(cursor,owned,el,options.ref);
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
    if (cursor.pending) cursor.pending.push(instance.commitMount);
    else instance.commitMount();
  };
}
/** Boundaries retain their server nodes until the first structural update. */
function removeBetween(start: Comment, end: Comment): void {
  let node = start.nextSibling;
  while (node && node !== end) { const next = node.nextSibling; node.parentNode!.removeChild(node); node = next; }
}
function createRange(parent: Element | DocumentFragment, before: Node | null, label: string): [Comment,Comment] {
  const start = parent.ownerDocument!.createComment(label);
  const end = parent.ownerDocument!.createComment("/"+label);
  parent.insertBefore(start,before); parent.insertBefore(end,before);
  return [start,end];
}
function validateKey(key: unknown): void {
  if (typeof key !== "string" && (typeof key !== "number" || !Number.isFinite(key))) throw new TypeError("Hydration list keys must be strings or finite numbers");
}
function keyLabel(key: unknown): string {
  // UTF-16 hex encoding avoids comment syntax and preserves lone surrogates.
  const raw = typeof key + ":" + String(key);
  return Array.from({length:raw.length},(_,i)=>raw.charCodeAt(i).toString(16).padStart(4,"0")).join("");
}
/** A fresh branch is created in a temporary range with the same marker protocol.
 * New client nodes are mounted using hydration instructions in creation mode.
 */
function freshCursor(parent: Element | DocumentFragment, before: Node, pending?:Cursor["pending"]): Cursor {
  return {parent,next:before,creating:true,pending};
}
export function when(condition: () => boolean, yes: HydrationMount, no?: HydrationMount): HydrationMount {
  return (cursor,owner) => {
    const parent=cursor.parent;
    const initial=Boolean(condition());
    const label="rv:when:"+(initial?"1":"0");
    let start:Comment,end:Comment;
    let branch=createComponentOwner(owner);
    if(cursor.creating){
      [start,end]=createRange(parent,cursor.next!,label);
      (initial?yes:no)?.(freshCursor(parent,end,cursor.pending),branch);
    }else{
      start=marker(cursor,label);
      (initial?yes:no)?.(cursor,branch);
      end=marker(cursor,"/"+label);
    }
    let previous=initial;
    owner.run(()=>effect(()=>{
      const next=Boolean(condition());
      if(next===previous)return;
      untrack(()=>{
        const candidate=createComponentOwner(owner);
        const temp=parent.ownerDocument!.createComment("rv:pending");
        parent.insertBefore(temp,end);
        try{
          (next?yes:no)?.(freshCursor(parent,end),candidate);
        }catch(error){
          candidate.dispose();removeBetween(temp,end);temp.remove();throw error;
        }
        branch.dispose();removeBetween(start,temp);temp.remove();
        branch=candidate;previous=next;
        start.data="rv:when:"+(next?"1":"0");end.data="/"+start.data;
      });
    }));
  };
}
export function each<T,K>(read: () => readonly T[], key: (item:T)=>K, render:(item:()=>T,index:()=>number)=>HydrationMount): HydrationMount {
  return (cursor,owner)=>{
    const parent=cursor.parent;
    type Entry={owner:ComponentOwner;start:Comment;end:Comment;item:ReturnType<typeof signal<T>>;index:ReturnType<typeof signal<number>>};
    const entries=new Map<K,Entry>();
    const snapshot=()=>{
      const seen=new Set<K>();
      const items=read().map((item,index)=>{
        const id=key(item);
        validateKey(id);
        if(seen.has(id))throw new Error("Duplicate list key");
        seen.add(id);return {item,index,id};
      });
      return {items,seen};
    };
    const initial=snapshot().items;
    let end:Comment;
    if(cursor.creating){
      [,end]=createRange(parent,cursor.next!,"rv:each");
    }else marker(cursor,"rv:each");
    const create=(data:ReturnType<typeof snapshot>["items"][number],before:Node,pending?:Cursor["pending"]):Entry=>{
      const owned=createComponentOwner(owner),item=signal(data.item),index=signal(data.index);
      const [start,end]=createRange(parent,before,"rv:item:"+keyLabel(data.id));
      try{owned.run(()=>render(item,index)(freshCursor(parent,end,pending),owned));}
      catch(error){
        try { owned.dispose(); }
        finally { removeBetween(start,end);start.remove();end.remove(); }
        throw error;
      }
      return {owner:owned,start,end,item,index};
    };
    for(const data of initial){
      if(cursor.creating){entries.set(data.id,create(data,end!,cursor.pending));continue;}
      const owned=createComponentOwner(owner),item=signal(data.item),index=signal(data.index);
      const label="rv:item:"+keyLabel(data.id);
      const start=marker(cursor,label);
      owned.run(()=>render(item,index)(cursor,owned));
      const finish=marker(cursor,"/"+label);
      entries.set(data.id,{owner:owned,start,end:finish,item,index});
    }
    if(!cursor.creating)end=marker(cursor,"/rv:each");
    let first=true;
    owner.run(()=>effect(()=>{
      const {items:next,seen:wanted}=snapshot();
      if(first){first=false;return;}
      untrack(()=>batch(()=>{
        const rows=next.map(data=>entries.get(data.id));
        // Validate the whole snapshot before publishing any item changes.
        if(entries.size===next.length && rows.every((row,i)=>row?.index()===i)){
          for(const data of next)rows[data.index]!.item.set(data.item);
          return;
        }
        const discard=(entry:Entry)=>{
          try { entry.owner.dispose(); }
          finally { removeBetween(entry.start,entry.end);entry.start.remove();entry.end.remove(); }
        };
        reconcileKeyedRanges(parent,end,rows,(i,anchor)=>create(next[i],anchor),discard);
        for(const [id,entry] of entries)if(!wanted.has(id)){discard(entry);entries.delete(id);}
        for(const data of next){
          const entry=rows[data.index]!;
          entries.set(data.id,entry);
          entry.item.set(data.item);entry.index.set(data.index);
        }
      }));
    }));
  };
}
const active = new WeakSet<Element | DocumentFragment>();
export interface HydrationOptions {
  mismatch?: "throw" | "remount";
  /** Opt-in metadata for initial mismatches and streamed root timeouts. */
  onDiagnostic?: (event:HydrationDiagnostic)=>void | Promise<void>;
  onMismatch?: (error:HydrationMismatch)=>void;
}
// Moving the original nodes to a fragment blurs the focused control. Keep
// only the original node and selection, never a copy of the user's input.
function captureFocus(parent:Element | DocumentFragment): (()=>void) | undefined {
  const doc=parent.ownerDocument;
  const focused=doc.activeElement as HTMLElement | null;
  if(!focused || focused===parent || !parent.contains(focused) || typeof focused.focus!=="function")return;
  let selection:[number,number,"forward"|"backward"|"none"] | undefined;
  if(focused.localName==="input" || focused.localName==="textarea"){
    const field=focused as HTMLInputElement | HTMLTextAreaElement;
    if(field.selectionStart!=null && field.selectionEnd!=null)
      selection=[field.selectionStart,field.selectionEnd,field.selectionDirection??"none"];
  }
  return ()=>{
    if(!focused.isConnected || !parent.contains(focused))return;
    // Respect focus intentionally moved to another control during recovery.
    if(doc.activeElement && doc.activeElement!==doc.body)return;
    focused.focus({preventScroll:true});
    if(selection && doc.activeElement===focused)
      (focused as HTMLInputElement | HTMLTextAreaElement).setSelectionRange(...selection);
  };
}
/** Strict by default. Explicit recovery replaces only the requested root's children. */
export function hydrate<P>(parent: Element | DocumentFragment, setup: Component<P,HydrationMount>, props: Readonly<P>, options: HydrationOptions = {}): () => void {
  if (active.has(parent)) throw new Error("Root is already hydrated");
  active.add(parent);
  let instance: MountableComponentInstance<HydrationMount> | undefined;
  let original: DocumentFragment | undefined;
  let restoreFocus: (()=>void) | undefined;
  try {
    const attached = instantiate(setup,props);
    instance = attached;
    const pending: Array<() => void> = [];
    const trace:Trace|undefined=options.onDiagnostic ? {root:parent} : undefined;
    const cursor: Cursor = {parent,next:parent.firstChild,pending,trace};
    try {
      marker(cursor,"rv:root:1");
      attached.owner.run(() => attached.output(cursor,attached.owner));
      marker(cursor,"/rv:root:1");
      complete(cursor);
    } catch (error) {
      if (!(error instanceof HydrationMismatch)) throw error;
      const issue=trace?.error===error ? trace : undefined;
      reportDiagnostic(options.onDiagnostic,issue?.reason??"custom",issue?.path??null,options.mismatch??"throw");
      options.onMismatch?.(error);
      if (options.mismatch!=="remount") throw error;
      attached.dispose();
      pending.length=0;
      const fresh=instantiate(setup,props);
      instance=fresh;
      restoreFocus=captureFocus(parent);
      original=parent.ownerDocument.createDocumentFragment();
      while(parent.firstChild)original.appendChild(parent.firstChild);
      const [,end]=createRange(parent,null,"rv:root:1");
      fresh.owner.run(()=>fresh.output(freshCursor(parent,end,pending),fresh.owner));
    }
    // A throwing mount hook must never trigger a second setup.
    for (const commit of pending.splice(0)) commit();
    instance.commitMount();
    original=undefined;
  } catch (error) {
    const failures=[error];
    try { instance?.dispose(); } catch (cleanup) { failures.push(cleanup); }
    try {
      if (original) {
        parent.replaceChildren(original);
        restoreFocus?.();
      }
    } catch (rollback) { failures.push(rollback); }
    finally { active.delete(parent); }
    if(failures.length>1)throw new AggregateError(failures,"Hydration and cleanup failed");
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

export { registerIsland } from "./islands.js";
export type { IslandStrategy, IslandStatus, IslandDefinition, IslandHandle } from "./islands.js";

export interface StreamHydrationOptions extends HydrationOptions {
  /** Cancels waiting only. Use the returned disposer after attachment. */
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** Wait for the server's closing root comment before validating or attaching. */
export async function hydrateWhenReady<P>(
  parent: Element | DocumentFragment,
  setup: Component<P,HydrationMount>,
  props: Readonly<P>,
  options: StreamHydrationOptions = {}
): Promise<() => void> {
  const {signal, timeoutMs = 10000} = options;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2147483647)
    throw new RangeError("Invalid hydration timeout");
  signal?.throwIfAborted();
  const completeRoot = () => parent.lastChild?.nodeType === 8 && parent.lastChild.nodeValue === "/rv:root:1";
  if (!completeRoot()) {
    const Observer = parent.ownerDocument.defaultView?.MutationObserver;
    if (!Observer) throw new Error("Waiting for streamed HTML requires MutationObserver");
    await new Promise<void>((resolve,reject) => {
      const observer = new Observer(() => {
        if (completeRoot()) { cleanup(); resolve(); }
      });
      const timer = setTimeout(() => {
        cleanup();
        reportDiagnostic(options.onDiagnostic,"timeout",null,"throw");
        reject(new HydrationMismatch("Timed out waiting for the closing root marker"));
      },timeoutMs);
      function cancel() { cleanup(); reject(signal?.reason); }
      function cleanup() {
        clearTimeout(timer);
        observer.disconnect();
        signal?.removeEventListener("abort",cancel);
      }
      observer.observe(parent,{childList:true});
      signal?.addEventListener("abort",cancel,{once:true});
    });
  }
  signal?.throwIfAborted();
  return hydrate(parent,setup,props,options);
}
