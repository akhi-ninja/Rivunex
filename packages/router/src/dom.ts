import {createComponentOwner,effect,onDispose,untrack,type ComponentOwner} from "@rivunex/core";
import {element,text,type DOMMount} from "@rivunex/runtime-dom";
import type {Router,RouteState} from "./index.js";
export type RouteView = (state:RouteState,outlet:DOMMount)=>DOMMount;
export interface ViewEntry {
  view?:RouteView;
  load?:()=>Promise<RouteView>;
  /** Persistent shell. Mount the supplied outlet once, synchronously. */
  layout?:(state:()=>RouteState,outlet:DOMMount)=>DOMMount;
  error?:(error:unknown,state:RouteState)=>DOMMount;
}
type Views=Readonly<Record<string,ViewEntry>>;
export interface ViewOptions {
  views:Views;
  notFound?:DOMMount;
  loading?:DOMMount;
  error?:(error:unknown)=>DOMMount;
  restoreScroll?:Window;
}
const entryFor=(views:Views,name:string)=>Object.hasOwn(views,name)?views[name]:undefined;
type Loader=NonNullable<ViewEntry["load"]>;
const modules=new WeakMap<Router,WeakMap<Loader,Promise<RouteView>>>();
function resolveView(router:Router,entry?:ViewEntry):Promise<RouteView|undefined>{
  if(entry?.view || !entry?.load)return Promise.resolve(entry?.view);
  const load=entry.load;
  let cache=modules.get(router);
  if(!cache){cache=new WeakMap();modules.set(router,cache);}
  let task=cache.get(load);
  if(!task){
    task=Promise.resolve().then(load);
    cache.set(load,task);
    void task.catch(()=>{if(cache.get(load)===task)cache.delete(load);});
  }
  return task;
}

/** Preload modules only. Route data warming is separately guarded by router.prefetch. */
export async function prefetchViews(router:Router,to:string,views:Views):Promise<void>{
  const match = router.resolve ? router.resolve(to) : router.match(to);
  await Promise.all(match.matched.map(route=>resolveView(router,entryFor(views,route.name))));
}

function scrollManager(win:Window){
  const previous=win.history.scrollRestoration;
  win.history.scrollRestoration="manual";
  const positions=new Map<string,[number,number]>();
  let visible:string|undefined;
  return {
    save(){
      if(visible===undefined)return;
      positions.delete(visible);
      positions.set(visible,[win.scrollX,win.scrollY]);
      if(positions.size>100)positions.delete(positions.keys().next().value!);
      visible=undefined;
    },
    restore(state:RouteState){
      visible=state.match.url;
      if(!state.navigation||state.navigation==="initial")return;
      const position=state.navigation==="pop" && positions.get(visible);
      if(position){win.scrollTo(...position);return;}
      if(state.match.hash){
        let id=state.match.hash.slice(1);
        try{id=decodeURIComponent(id);}catch{ /* use literal ID */ }
        const target=win.document.getElementById(id);
        if(target){target.scrollIntoView();return;}
      }
      win.scrollTo(0,0);
    },
    dispose(){win.history.scrollRestoration=previous;positions.clear();}
  };
}

type Point={parent:Parameters<DOMMount>[0];owner:ComponentOwner;anchor:Comment};
function point(parent:Point["parent"],owner:ComponentOwner,before?:Node):Point{
  const anchor=parent.ownerDocument.createComment("rivunex:route");
  parent.insertBefore(anchor,before??null);
  owner.run(()=>onDispose(()=>anchor.remove()));
  return {parent,owner,anchor};
}

/** Preserve common layout owners while rebuilding snapshot views on navigation. */
export function RouterView(router:Router,options:ViewOptions):DOMMount {
  return (parent,owner,before)=>{
    const boundary=createComponentOwner(owner);
    const root=point(parent,boundary,before);
    const scroll=options.restoreScroll && scrollManager(options.restoreScroll);
    const frames:{name:string;scope:ComponentOwner;outlet:Point}[]=[];
    const destination=()=>frames.at(-1)?.outlet??root;
    let current:ComponentOwner|undefined,version=0;
    const show=(mount:DOMMount)=>{
      current?.dispose();
      const target=destination(),scope=createComponentOwner(target.owner);
      current=scope;
      try{scope.run(()=>mount(target.parent,scope,target.anchor));}
      catch(error){scope.dispose();current=undefined;throw error;}
    };
    boundary.run(()=>{
      onDispose(()=>{version++;scroll?.dispose();});
      effect(()=>{
        const state=router.state(),ticket=++version;
        const routes=state.match.matched;
        const entries=routes.map(r=>entryFor(options.views,r.name));
        const live=()=>boundary.active && ticket===version;
        const fail=(reason:unknown,index:number)=>{
          if(!live())return;
          for(let i=index;i>=0;i--){
            const fallback=entries[i]?.error;
            if(!fallback)continue;
            try{show(fallback(reason,state));return;}catch(error){reason=error;}
          }
          try{show(options.error?.(reason)??text("Unable to load page"));}
          catch{show(text("Unable to load page"));}
        };
        untrack(()=>{
          scroll?.save();
          current?.dispose();current=undefined;
          const layouts=routes.map((_,i)=>i).filter(i=>entries[i]?.layout);
          let depth=0;
          while(depth<frames.length && frames[depth].name===routes[layouts[depth]]?.name)depth++;
          while(frames.length>depth)frames.pop()!.scope.dispose();
          if(!state.match.name){show(options.notFound??text("Page not found"));scroll?.restore(state);return;}
          // Layouts wrap the snapshot views, including across path-only parents.
          for(const i of layouts.slice(depth)){
            const layout=entries[i]!.layout!;
            const target=destination(),scope=createComponentOwner(target.owner);
            let outlet:Point|undefined;
            const slot:DOMMount=(p,o,b)=>{
              if(outlet)throw Error("Duplicate layout outlet");
              outlet=point(p,o,b);
            };
            try{
              scope.run(()=>layout(router.state,slot)(target.parent,scope,target.anchor));
              if(!outlet)throw Error("Layout requires a synchronous outlet");
              frames.push({name:routes[i].name,scope,outlet});
            }catch(error){scope.dispose();fail(error,i);return;}
          }
          if(options.loading)show(options.loading);
          const tasks=entries.map((entry,index)=>resolveView(router,entry).catch(reason=>{throw {index,reason};}));
          void Promise.all(tasks).then(views=>{
            if(!live())return;
            let outlet:DOMMount=()=>{};
            let failedIndex=views.length-1;
            for(let i=views.length-1;i>=0;i--){
              const view=views[i];
              if(view){
                const child=outlet;
                outlet=(p,o,b)=>{failedIndex=i;view(state,child)(p,o,b);};
              }
            }
            try{show(outlet);}catch(error){fail(error,failedIndex);}
          },({index,reason})=>fail(reason,index)).then(()=>{if(live())scroll?.restore(state);});
        });
      });
    });
  };
}
export interface LinkOptions {to:string;label:string;replace?:boolean;prefetch?:{views?:Views;data?:boolean};onError?:(error:unknown)=>void;}
/** Accessible native anchor; modified clicks and non-primary clicks retain native behavior. */
export function Link(router:Router,options:LinkOptions):DOMMount {
  const href=router.match(options.to).url;
  const warm=()=>{
    const config=options.prefetch;
    if(!config)return;
    void Promise.all([
      config.views && prefetchViews(router,href,config.views),
      config.data && router.prefetch?.(href)
    ]).catch(error=>options.onError?.(error));
  };
  return element("a",{attrs:{href},bindings:{"aria-current":()=>router.state().match.url===href?"page":null},events:{...(options.prefetch?{pointerenter:warm,focus:warm}:{}),click:event=>{
    const click=event as MouseEvent;
    if(event.defaultPrevented||click.button!==0||click.metaKey||click.ctrlKey||click.shiftKey||click.altKey)return;
    event.preventDefault();
    void (options.replace?router.replace(href):router.navigate(href)).catch(error=>options.onError?.(error));
  }}},[text(options.label)]);
}
