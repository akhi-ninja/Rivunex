import { hydrate, type HydrationOptions, type HydrationMount } from "./index.js";
import type { Component } from "@rivunex/core";

export type IslandStrategy = "immediate" | "idle" | "visible" | "interaction" | "manual";
export type IslandStatus = "pending" | "loading" | "hydrated" | "failed" | "disposed";
export interface IslandDefinition<P> {
  strategy?: IslandStrategy;
  hydration?: HydrationOptions;
  /** Opt in to replaying plain clicks on explicit non-submit buttons. */
  replayClicks?: boolean;
  load: () => Promise<Component<P,HydrationMount>>;
  props: P;
  onError?: (error:unknown)=>void;
}
export interface IslandHandle {
  readonly status: IslandStatus;
  activate(): Promise<void>;
  dispose(): void;
}
type IdleWindow = Window & {
  requestIdleCallback?: (callback:()=>void,options?:{timeout:number})=>number;
  cancelIdleCallback?: (id:number)=>void;
};
const roots = new Set<Element>();
/** Independent, non-overlapping roots. Server HTML remains visible while loading. */
export function registerIsland<P>(root: Element, definition: IslandDefinition<P>): IslandHandle {
  for(const other of roots)if(other===root||other.contains(root)||root.contains(other))throw new Error("Overlapping island roots");
  roots.add(root);
  let status:IslandStatus="pending";
  let pending:Promise<void>|undefined;
  let stop: (()=>void)|undefined;
  let cancel:()=>void=()=>{};
  const win=root.ownerDocument.defaultView as IdleWindow|null;
  const clicks:HTMLButtonElement[]=[];
  const eligible=(button:HTMLButtonElement)=>root.contains(button) &&
    button.type==="button" && !button.matches(":disabled") && !button.closest("a[href]") &&
    !button.hasAttribute("popovertarget") && !button.hasAttribute("commandfor");
  const capture=(input:Event)=>{
    const event=input as MouseEvent;
    if (event.defaultPrevented || !event.cancelable || event.button!==0 ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target=event.target as Element|null;
    const button=target?.closest?.("button");
    if (!button || !eligible(button)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (clicks.length<16) clicks.push(button);
  };
  const stopCapture=()=>root.removeEventListener("click",capture,true);
  const activate=():Promise<void>=>{
    if(status==="disposed")return Promise.reject(new Error("Island disposed"));
    if(pending)return pending;
    cancel();
    status="loading";
    pending=Promise.resolve().then(()=>definition.load()).then(setup=>{
      if(status==="disposed")return;
      stopCapture();
      const detach=hydrate(root,setup,definition.props,definition.hydration);
      if((status as IslandStatus)==="disposed"){detach();return;}
      stop=detach;status="hydrated";
      for(const button of clicks.splice(0)){
        if(status!=="hydrated")break;
        if(eligible(button))button.click();
      }
    }).catch(error=>{
      stopCapture();clicks.length=0;
      if(status!=="disposed"){status="failed";definition.onError?.(error);}
      throw error;
    });
    return pending;
  };
  const trigger=()=>{void activate().catch(()=>{});};
  const handle:IslandHandle={
    get status(){return status;},
    activate,
    dispose(){
      if(status==="disposed")return;
      status="disposed";stopCapture();clicks.length=0;
      try{cancel();stop?.();}finally{roots.delete(root);}
    }
  };
  const strategy=definition.strategy??"immediate";
  try{
    if(strategy==="immediate")queueMicrotask(()=>{if(status==="pending")trigger();});
    else if(strategy==="idle"){
      if(win?.requestIdleCallback&&win.cancelIdleCallback){
        const id=win.requestIdleCallback(trigger,{timeout:2000});
        cancel=()=>win.cancelIdleCallback!(id);
      }else{
        const id=setTimeout(trigger,1);cancel=()=>clearTimeout(id);
      }
    }else if(strategy==="visible"){
      const Observer=(win as (Window & typeof globalThis)|null)?.IntersectionObserver;
      if(Observer){
        const observer=new Observer(entries=>{if(entries.some(entry=>entry.target===root&&entry.isIntersecting))trigger();});
        cancel=()=>observer.disconnect();observer.observe(root);
      }else queueMicrotask(()=>{if(status==="pending")trigger();});
    }else if(strategy==="interaction"){
      // Activation can start on pointerdown before the first click arrives.
      const events=["pointerdown","keydown","focusin","click"];
      for(const event of events)root.addEventListener(event,trigger,{capture:true,passive:true});
      if(definition.replayClicks)root.addEventListener("click",capture,true);
      cancel=()=>{for(const event of events)root.removeEventListener(event,trigger,true);};
    }else if(strategy!=="manual")throw new TypeError("Unknown island strategy");
  }catch(error){handle.dispose();throw error;}
  return handle;
}
