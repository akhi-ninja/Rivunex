import {signal,type Signal,type Component} from "@rivunex/core";
import {mount,type DOMContainer,type DOMMount} from "./index.js";

export interface HotData {rivunexState?:Map<string,unknown>;}
export interface HotContext {
  readonly data:HotData;
  accept(dependency:string,callback:(module:unknown)=>void):void;
  dispose(callback:(data:HotData)=>void):void;
  invalidate(message?:string):void;
}
export interface HotState {
  /** Stable explicit key; version the key when its data shape changes. */
  signal<T>(key:string,initial:T):Signal<T>;
}
/** Development-only explicit state scope; no automatic inference of local variables. */
export function createHotState(data:HotData={}):HotState{
  const values=data.rivunexState??=new Map<string,unknown>();
  const signals=new Map<string,Signal<unknown>>();
  return {
    signal<T>(key:string,initial:T):Signal<T>{
      if(!/^[A-Za-z0-9_.:-]{1,128}$/.test(key))throw new Error("Invalid hot state key");
      if(signals.has(key))return signals.get(key) as Signal<T>;
      const cell=signal(values.has(key)?values.get(key) as T:initial);
      const wrapper=Object.assign(()=>cell(),{
        set(value:T){cell.set(value);values.set(key,cell());},
        update(fn:(previous:T)=>T){cell.update(fn);values.set(key,cell());}
      }) as Signal<T>;
      values.set(key,cell());signals.set(key,wrapper as Signal<unknown>);
      return wrapper;
    }
  };
}
export type HotComponent<P>=(props:Readonly<P>,state:HotState)=>DOMMount;
export interface HotMount<P>{
  replace(component:HotComponent<P>):void;
  dispose():void;
}
/** Remount an owned root while retaining explicitly keyed signal values. */
export function mountHot<P>(parent:DOMContainer,component:HotComponent<P>,props:Readonly<P>,data:HotData={}):HotMount<P>{
  let stop:(()=>void)|undefined,disposed=false;
  const render=(setup:HotComponent<P>)=>{
    // Old asynchronous callbacks must not change the next generation's saved values.
    const staged:HotData={rivunexState:new Map(data.rivunexState)};
    const state=createHotState(staged);
    const adapted:Component<P,DOMMount>=p=>setup(p,state);
    const cleanup=mount(parent,adapted,props);
    data.rivunexState=staged.rivunexState;
    return cleanup;
  };
  stop=render(component);
  return {
    replace(next){
      if(disposed)throw new Error("Hot mount disposed");
      const focused=parent.ownerDocument.activeElement;
      const key=focused && parent.contains(focused) ? focused.getAttribute("data-rv-focus") : null;
      const field=focused as HTMLInputElement|null;
      const selection=key && field && (field.localName==="input"||field.localName==="textarea") &&
        field.selectionStart!==null ? [field.selectionStart,field.selectionEnd!,field.selectionDirection] as const : null;
      stop?.();stop=undefined;
      stop=render(next);
      if(key && parent.ownerDocument.activeElement===parent.ownerDocument.body){
        const matches=Array.from(parent.querySelectorAll<HTMLElement>("[data-rv-focus]"))
          .filter(node=>node.getAttribute("data-rv-focus")===key);
        if(matches.length!==1)return;
        const target=matches[0];
        target.focus({preventScroll:true});
        const input=target as HTMLInputElement;
        if(selection && input.selectionStart!=null && input.type===field?.type)
          input.setSelectionRange(selection[0],selection[1],selection[2]??undefined);
      }
    },
    dispose(){if(disposed)return;disposed=true;const cleanup=stop;stop=undefined;cleanup?.();}
  };
}
/** Accept a component dependency from a stable entry module. */
export function replaceHotRoot<P>(hot:HotContext,root:HotMount<P>,module:unknown,exportName="App"):void{
  {
    const next=module&&typeof module==="object"&&Object.hasOwn(module,exportName)?(module as Record<string,unknown>)[exportName]:undefined;
    if(typeof next!=="function"){hot.invalidate("Expected a Rivunex component export named "+exportName);return;}
    try{root.replace(next as HotComponent<P>);}catch{hot.invalidate("Rivunex hot replacement failed for "+exportName);}
  }
}
