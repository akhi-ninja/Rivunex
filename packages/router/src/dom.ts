import {createComponentOwner,effect,onDispose,untrack,type ComponentOwner} from "@rivunex/core";
import {element,text,type DOMMount} from "@rivunex/runtime-dom";
import type {Router,RouteState} from "./index.js";
export type RouteView = (state:RouteState,outlet:DOMMount)=>DOMMount;
export interface ViewEntry {view?:RouteView;load?:()=>Promise<RouteView>;}
export interface ViewOptions {views:Readonly<Record<string,ViewEntry>>;notFound?:DOMMount;loading?:DOMMount;error?:(error:unknown)=>DOMMount;}
/** Explicit route outlets; each committed navigation recreates its layout chain. */
export function RouterView(router:Router,options:ViewOptions):DOMMount {
  const cache=new Map<string,Promise<RouteView|undefined>>();
  const resolve=(name:string):Promise<RouteView|undefined>=>{
    const entry=Object.hasOwn(options.views,name)?options.views[name]:undefined;
    if(!entry)return Promise.resolve(undefined);
    if(entry.view)return Promise.resolve(entry.view);
    if(!entry.load)return Promise.resolve(undefined);
    let task=cache.get(name);
    if(!task){task=Promise.resolve().then(entry.load);cache.set(name,task);void task.catch(()=>{if(cache.get(name)===task)cache.delete(name);});}
    return task;
  };
  return (parent,owner,before)=>{
    const boundary=createComponentOwner(owner);
    const anchor=parent.ownerDocument!.createComment("rivunex:route");
    parent.insertBefore(anchor,before??null);
    let current:ComponentOwner|undefined,version=0;
    const show=(mount:DOMMount)=>{
      current?.dispose();current=createComponentOwner(boundary);
      try{current.run(()=>mount(parent,current!,anchor));}catch(error){current.dispose();current=undefined;throw error;}
    };
    boundary.run(()=>{
      onDispose(()=>{version++;current?.dispose();anchor.remove();});
      effect(()=>{
        const state=router.state(),ticket=++version;
        untrack(()=>{
          if(!state.match.name){show(options.notFound??text("Page not found"));return;}
          if(options.loading)show(options.loading);
          void Promise.all(state.match.matched.map(route=>resolve(route.name))).then(views=>{
            if(!boundary.active||version!==ticket)return;
            let outlet:DOMMount=()=>{};
            for(let i=views.length-1;i>=0;i--){const view=views[i];if(view){const child=outlet;outlet=(p,o,b)=>view(state,child)(p,o,b);}}
            show(outlet);
          }).catch(error=>{
            if(boundary.active&&version===ticket)show(options.error?.(error)??text("Unable to load page"));
          }).catch(()=>{ /* A failing fallback is not retried. */ });
        });
      });
    });
  };
}
export interface LinkOptions {to:string;label:string;replace?:boolean;onError?:(error:unknown)=>void;}
/** Accessible native anchor; modified clicks and non-primary clicks retain native behavior. */
export function Link(router:Router,options:LinkOptions):DOMMount {
  const href=router.match(options.to).url;
  return element("a",{attrs:{href},bindings:{"aria-current":()=>router.state().match.url===href?"page":null},events:{click:event=>{
    const click=event as MouseEvent;
    if(event.defaultPrevented||click.button!==0||click.metaKey||click.ctrlKey||click.shiftKey||click.altKey)return;
    event.preventDefault();
    void (options.replace?router.replace(href):router.navigate(href)).catch(error=>options.onError?.(error));
  }}},[text(options.label)]);
}
/** Preload explicit view modules without running guards or data loaders. */
export async function prefetchViews(router:Router,to:string,views:Readonly<Record<string,ViewEntry>>):Promise<void>{
  await Promise.all(router.match(to).matched.map(route=>Object.hasOwn(views,route.name)?views[route.name].load?.():undefined));
}
