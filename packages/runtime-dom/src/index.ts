import { createComponentOwner, instantiate, effect, onDispose, signal, untrack, type ComponentOwner, type Component } from "@rivunex/core";
import type { HostRenderer } from "@rivunex/renderer";

export type DOMContainer = Element | DocumentFragment;
export type DOMMount = (parent: DOMContainer, owner: ComponentOwner, before?: Node) => void;
export type DOMBinding = unknown;
const svgNS = "http://www.w3.org/2000/svg";
const unsafeTags = new Set(["script","iframe","object","embed","base","link","meta","style"]);
const urlNames = new Set(["href","src","action","formaction","poster","cite","background","xlink:href"]);
const blockedNames = new Set(["innerhtml","outerhtml","srcdoc","innertext","textcontent","srcset","imagesrcset","ping","autofocus"]);
const propertyNames = new Set(["value","checked","selected","disabled","multiple","readOnly","indeterminate"]);

function safeURL(value: string, document: Document): string {
  // Resolve using the owning document, reject executable/unknown schemes.
  const normalized = value.replace(/[\u0000-\u0020\u007f]/g,"");
  if (!normalized || /^[#/?]/.test(normalized) && !normalized.startsWith("//")) return value;
  // Use a fixed safe base for relative URLs, including about:blank documents.
  const parsed = new URL(normalized, /^https?:/.test(document.baseURI) ? document.baseURI : "https://rivunex.invalid/");
  if (!["http:","https:","mailto:","tel:"].includes(parsed.protocol)) throw new Error("Unsafe DOM URL");
  return value;
}

export function setDOMProperty(node: Element, name: string, value: unknown): void {
  const lower = name.toLowerCase();
  if (!/^[a-zA-Z_][a-zA-Z0-9_.:-]*$/.test(name) || lower.startsWith("on") || blockedNames.has(lower) || lower === "style" || lower === "xmlns" || lower === "is") {
    throw new Error("Unsupported DOM property: " + name);
  }
  const attr = name === "className" ? "class" : name === "htmlFor" ? "for" : name === "readOnly" ? "readonly" : name;
  if (value != null && typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") throw new TypeError("DOM properties require primitive values");
  if (urlNames.has(lower) && value != null && value !== false) value = safeURL(String(value),node.ownerDocument);
  if (propertyNames.has(name) && name in node) {
    if (name === "value") Reflect.set(node,name,value == null ? "" : String(value));
    else Reflect.set(node,name,Boolean(value));
    return;
  }
  if (value == null || (value === false && !lower.startsWith("aria-") && !lower.startsWith("data-"))) node.removeAttribute(attr);
  else node.setAttribute(attr, value === true && !lower.startsWith("aria-") && !lower.startsWith("data-") ? "" : String(value));
}

function createElement(document: Document, tag: string, namespace?: "svg"): Element {
  if (!/^[a-zA-Z][a-zA-Z0-9-]*$/.test(tag) || unsafeTags.has(tag.toLowerCase())) throw new Error("Unsupported DOM element: " + tag);
  return namespace === "svg" || tag === "svg" ? document.createElementNS(svgNS,tag) : document.createElement(tag);
}
export function createDOMHost(document: Document): HostRenderer<Node,DOMContainer> {
  return {
    createElement:tag=>createElement(document,tag),
    createText:value=>document.createTextNode(value),
    setText(node,value){if(node.nodeType!==3) throw new Error("Expected text node");node.nodeValue=value;},
    setProperty(node,name,value){if(node.nodeType!==1)throw new Error("Expected element");setDOMProperty(node as Element,name,value);},
    insert(parent,node,before){parent.insertBefore(node,before??null);},
    remove(parent,node){if(node.parentNode===parent)parent.removeChild(node);},
    listen(node,event,handler){node.addEventListener(event,handler);return()=>node.removeEventListener(event,handler);}
  };
}

function ownNode(parent: DOMContainer,node: Node,owner: ComponentOwner,before?: Node): void {
  owner.run(()=>{
    parent.insertBefore(node,before??null);
    onDispose(()=>{if(node.parentNode===parent)parent.removeChild(node);});
  });
}
export function text(value: string | number | (()=>string|number|null|undefined)): DOMMount {
  return (parent,owner,before)=>{
    const node=parent.ownerDocument!.createTextNode("");
    ownNode(parent,node,owner,before);
    owner.run(()=>{
      if(typeof value==="function") effect(()=>{node.data=String(value()??"");});
      else node.data=String(value);
    });
  };
}
export type ElementRef = ((node: Element | null) => void) | {current: Element | null};

/** Both renderers bind refs to the lifetime of the element's owner. */
export function attachRef(owner: ComponentOwner, node: Element, ref: ElementRef): void {
  if (!owner.active) return;
  owner.run(() => untrack(() => {
    if (typeof ref === "function") {
      onDispose(() => ref(null));
      ref(node);
    } else {
      if (!ref || typeof ref !== "object" || !("current" in ref)) throw new TypeError("Invalid element ref");
      onDispose(() => { if (ref.current === node) ref.current = null; });
      ref.current = node;
    }
  }));
}
export interface ElementOptions {
  ref?: ElementRef | null;
  attrs?: Readonly<Record<string,unknown>>;
  bindings?: Readonly<Record<string,()=>unknown>>;
  events?: Readonly<Record<string,(event:Event)=>void>>;
  styles?: Readonly<Record<string,string|number|null|(()=>string|number|null)>>;
  namespace?: "svg";
}
export function element(tag:string,options:ElementOptions={},children:readonly DOMMount[]=[]):DOMMount {
  return (parent,owner,before)=>{
    const childOwner=createComponentOwner(owner);
    try {
      const inherited=parent.nodeType===1 && (parent as Element).namespaceURI===svgNS && (parent as Element).localName!=="foreignObject";
      const node=createElement(parent.ownerDocument!,tag,options.namespace??(inherited?"svg":undefined));
      childOwner.run(()=>{
        for(const [key,value] of Object.entries(options.attrs??{}))setDOMProperty(node,key,value);
        for(const [key,read] of Object.entries(options.bindings??{}))effect(()=>{setDOMProperty(node,key,read());});
        for(const [key,read] of Object.entries(options.styles??{})){
          if(!/^(--[a-zA-Z0-9_-]+|[a-zA-Z-]+)$/.test(key))throw new Error("Invalid CSS property");
          const style=(node as HTMLElement|SVGElement).style;
          const apply=(v:string|number|null)=>{if(v==null)style.removeProperty(key);else style.setProperty(key,String(v));};
          if(typeof read==="function")effect(()=>apply(read()));else apply(read);
        }
        for(const [event,handler] of Object.entries(options.events??{})){
          node.addEventListener(event,handler);
          onDispose(()=>node.removeEventListener(event,handler));
        }
        ownNode(parent,node,childOwner,before);
        for(const child of children)child(node,childOwner);
        if(options.ref!=null)attachRef(childOwner,node,options.ref);
      });
    }catch(error){try{childOwner.dispose();}catch(cleanup){throw new AggregateError([error,cleanup],"DOM mount failed");}throw error;}
  };
}
export function child<P>(setup:Component<P,DOMMount>,props:Readonly<P>):DOMMount {
  return (parent,owner,before)=>{
    const instance=instantiate(setup,props,owner);
    try{instance.output(parent,instance.owner,before);instance.commitMount();}
    catch(error){try{instance.dispose();}catch(cleanup){throw new AggregateError([error,cleanup],"Child mount failed");}throw error;}
  };
}
export function mount<P>(parent:DOMContainer,setup:Component<P,DOMMount>,props:Readonly<P>):()=>void {
  const instance=instantiate(setup,props);
  try{instance.output(parent,instance.owner);instance.commitMount();}
  catch(error){try{instance.dispose();}catch(cleanup){throw new AggregateError([error,cleanup],"Application mount failed");}throw error;}
  return ()=>instance.dispose();
}

/** Recover synchronous setup, attachment and mount-hook failures in one DOM subtree. */
export function errorBoundary(content: DOMMount, fallback: (error: unknown) => DOMMount): DOMMount {
  return (parent, owner, before) => {
    function attempt(render: () => DOMMount): void {
      const scope = createComponentOwner(owner);
      try {
        scope.run(() => untrack(() => render()(parent,scope,before)));
      } catch (error) {
        try { scope.dispose(); }
        catch (cleanup) { throw new AggregateError([error,cleanup],"Boundary mount and cleanup failed"); }
        throw error;
      }
    }
    try { attempt(() => content); }
    catch (error) { attempt(() => fallback(error)); }
  };
}

/** Stable anchor and owned branch. Does not rerender the parent component. */
export function when(condition:()=>boolean,yes:DOMMount,no?:DOMMount):DOMMount {
  return (parent,owner,before)=>{
    const boundary=createComponentOwner(owner);
    const end=parent.ownerDocument!.createComment("rivunex:when");
    ownNode(parent,end,boundary,before);
    let branch:ComponentOwner|undefined;
    let previous:boolean|undefined;
    boundary.run(()=>{
      onDispose(()=>branch?.dispose());
      effect(()=>{
        const next=Boolean(condition());
        if(next===previous)return;
        untrack(()=>{
          branch?.dispose();branch=undefined;previous=undefined;
          const render=next?yes:no;
          if(render){
            const fresh=createComponentOwner(boundary);
            try{render(parent,fresh,end);branch=fresh;}
            catch(error){fresh.dispose();throw error;}
          }
          previous=next;
        });
      });
    });
  };
}

/** Keyed local reconciliation: moves existing node ranges and updates per-item signals. */
export function each<T,K>(read:()=>readonly T[],key:(item:T)=>K,render:(item:()=>T,index:()=>number)=>DOMMount):DOMMount {
  return (parent,owner,before)=>{
    const boundary=createComponentOwner(owner);
    const doc=parent.ownerDocument!;
    const end=doc.createComment("rivunex:each");
    ownNode(parent,end,boundary,before);
    type Entry={owner:ComponentOwner;start:Comment;end:Comment;item:ReturnType<typeof signal<T>>;index:ReturnType<typeof signal<number>>};
    const entries=new Map<K,Entry>();
    boundary.run(()=>{
      onDispose(()=>{for(const entry of entries.values())entry.owner.dispose();entries.clear();});
      effect(()=>{
        const items=read().map((item,index)=>({item,index,key:key(item)}));
        const keys=new Set<K>();
        for(const item of items){if(keys.has(item.key))throw new Error("Duplicate list key");keys.add(item.key);}
        untrack(()=>{
          for(const [k,entry] of entries){if(!keys.has(k)){entry.owner.dispose();entries.delete(k);}}
          for(const data of items){
            let entry=entries.get(data.key);
            if(!entry){
              const owned=createComponentOwner(boundary);
              entry={owner:owned,start:doc.createComment("rivunex:item"),end:doc.createComment("/rivunex:item"),item:signal(data.item),index:signal(data.index)};
              try{
                ownNode(parent,entry.start,owned,end);ownNode(parent,entry.end,owned,end);
                const mounted=owned.run(()=>render(entry!.item,entry!.index));
                mounted(parent,owned,entry.end);
                entries.set(data.key,entry);
              }catch(error){owned.dispose();throw error;}
            }else{entry.item.set(data.item);entry.index.set(data.index);}
          }
          let anchor:Node=end;
          for(let i=items.length-1;i>=0;i--){
            const entry=entries.get(items[i].key)!;
            if(entry.end.nextSibling!==anchor){
              const fragment=doc.createDocumentFragment();
              let node:Node|null=entry.start;
              while(node){
                const next:Node|null=node.nextSibling;
                fragment.appendChild(node);
                if(node===entry.end)break;
                node=next;
              }
              parent.insertBefore(fragment,anchor);
            }
            anchor=entry.start;
          }
        });
      });
    });
  };
}

/** Render a component's children without converting mount instructions to text. */
export function slot(value: DOMMount | string | number | null | undefined): DOMMount {
  if (typeof value === "function") return value;
  return value == null ? fragment([]) : text(value);
}

/** Mount a group of instructions without adding a wrapper element. */
export function fragment(children: readonly DOMMount[]): DOMMount {
  return (parent,owner,before)=>{for(const mountChild of children)mountChild(parent,owner,before);};
}
