import {signal, effect, untrack, createComponentOwner,onDispose,type ComponentOwner} from "@rivunex/core";
import type {NativeMount} from "./index.js";
export type ScreenParams=Readonly<Record<string,string>>;
export interface Screen {readonly name:string;readonly params:ScreenParams;readonly key:number;}
export interface NavigationOptions {readonly screens:readonly string[];readonly initial:string;readonly params?:ScreenParams;readonly maxDepth?:number;readonly guard?:(from:Screen,to:Screen)=>boolean;}
export function createNativeNavigation(options:NavigationOptions){
  const names=new Set(options.screens);
  if(names.size!==options.screens.length||[...names].some(n=>! /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(n)))throw Error("Invalid screen registry");
  const max=options.maxDepth??64;if(!Number.isSafeInteger(max)||max<1||max>1000)throw Error("Invalid screen stack limit");
  let key=0,busy=false,disposed=false;
  function screen(name:string,params:ScreenParams={}):Screen{
    if(!names.has(name))throw Error("Unknown screen");
    const copy:Record<string,string>=Object.create(null);
    const entries=Object.entries(params);if(entries.length>64)throw Error("Too many screen parameters");
    for(const [k,v] of entries){if(!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(k)||typeof v!=="string"||v.length>4096)throw Error("Invalid screen parameter");copy[k]=v;}
    return Object.freeze({name,params:Object.freeze(copy),key:++key});
  }
  const stack=signal<readonly Screen[]>(Object.freeze([screen(options.initial,options.params)]));
  const current=()=>stack()[stack().length-1];
  function change(build:(old:readonly Screen[])=>readonly Screen[]):boolean{
    if(disposed)throw Error("Navigation disposed");
    if(busy)throw Error("Reentrant navigation");
    busy=true;
    try{
      const old=stack(),next=build(old);
      if(next===old)return false;
      if(next.length>max)throw Error("Screen stack limit exceeded");
      if(options.guard&&options.guard(old[old.length-1],next[next.length-1])!==true)return false;
      stack.set(Object.freeze([...next]));return true;
    }finally{busy=false;}
  }
  return Object.freeze({current,stack:()=>stack(),canGoBack:()=>stack().length>1,
    push:(name:string,params?:ScreenParams)=>change(old=>[...old,screen(name,params)]),
    replace:(name:string,params?:ScreenParams)=>change(old=>[...old.slice(0,-1),screen(name,params)]),
    reset:(name:string,params?:ScreenParams)=>change(()=>[screen(name,params)]),
    back:()=>change(old=>old.length>1?old.slice(0,-1):old),
    dispose(){if(busy)throw Error("Navigation in progress");disposed=true;}
  });
}
export type NativeNavigation=ReturnType<typeof createNativeNavigation>;
/** Only the current screen is mounted. Back remounts the previous screen; local state is not retained. */
export function NativeScreenView<H>(navigation:NativeNavigation,views:Readonly<Record<string,(screen:Screen)=>NativeMount<H>>>):NativeMount<H>{
  return (host,parent,owner,before)=>{
    const boundary=createComponentOwner(owner);let mounted:ComponentOwner|undefined;let previous=-1;
    try{boundary.run(()=>{
      onDispose(()=>{mounted?.dispose();mounted=undefined;});
      effect(()=>{
        const screen=navigation.current();if(screen.key===previous)return;
        untrack(()=>{
          if(!Object.hasOwn(views,screen.name))throw Error("Screen view not registered");
          mounted?.dispose();mounted=undefined;previous=-1;
          const next=createComponentOwner(boundary);
          try{next.run(()=>views[screen.name](screen)(host,parent,next,before));mounted=next;previous=screen.key;}
          catch(error){next.dispose();throw error;}
        });
      });
    });}catch(error){boundary.dispose();throw error;}
  };
}
/** Explicit allowlisted link mapping; no URL parser or OS registration assumed. */
export function openNativeLink(navigation:NativeNavigation,link:string,resolve:(link:string)=>{name:string;params?:ScreenParams}|null):boolean{
  if(typeof link!=="string"||link.length>8192||/[\u0000-\u001f\u007f]/.test(link))throw Error("Invalid native link");
  const destination=resolve(link);return destination?navigation.push(destination.name,destination.params):false;
}
