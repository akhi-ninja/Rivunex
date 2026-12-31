import {signal,untrack,type Signal,createComponentOwner,instantiate,effect,onDispose,type Component,type ComponentOwner} from "@rivunex/core";
export const nativeProtocolVersion=1;
export type ViewKind="view"|"text"|"button"|"input"|"scroll"|"image";
export type NativeValue=string|number|boolean|null;
export type NativeEvent={readonly type:"press"}|{readonly type:"change";readonly value:string};
/** Synchronous host contract. Adapters must marshal operations onto the platform UI thread.
 * Handles are host-defined; the renderer does not use DOM or WebView APIs.
 */
export interface NativeHost<H>{
  readonly protocolVersion:1;
  readonly platform:"ios"|"android"|"test";
  create(kind:ViewKind):H;
  set(handle:H,property:string,value:NativeValue):void;
  insert(parent:H,child:H,before?:H):void;
  remove(parent:H,child:H):void;
  destroy(handle:H):void;
  listen(handle:H,event:NativeEvent["type"],callback:(event:NativeEvent)=>void):()=>void;
}
export type NativeMount<H>=(host:NativeHost<H>,parent:H,owner:ComponentOwner,before?:H)=>void;
export interface NativeOptions{
  readonly props?:Readonly<Record<string,NativeValue>>;
  readonly bindings?:Readonly<Record<string,()=>NativeValue>>;
  readonly events?:Partial<Record<NativeEvent["type"],(event:NativeEvent)=>void>>;
}
const common=new Set(["accessibilityLabel","accessibilityHint","testID","backgroundColor","color","padding","gap","direction","wrap","width","borderColor","borderRadius","hidden","theme"]);
const specific:Record<ViewKind,Set<string>>={view:new Set(),scroll:new Set(),image:new Set(["asset"]),text:new Set(["text","variant","headingLevel"]),button:new Set(["text","disabled","tone"]),input:new Set(["value","disabled","inputType","required","invalid","error","label"])};
function validate(kind:ViewKind,name:string,value:NativeValue){
  if(name==="asset"&&(typeof value!=="string"||!/^[a-z][a-z0-9_]{0,63}$/.test(value)))throw Error("Expected a bundled native asset name");
  if(!common.has(name)&&!specific[kind].has(name))throw Error("Unsupported native property: "+name);
  if(value!==null&&typeof value!=="string"&&typeof value!=="boolean"&&(typeof value!=="number"||!Number.isFinite(value)))throw Error("Native properties must be finite primitives");
}
export function nativeElement<H>(kind:ViewKind,options:NativeOptions={},children:readonly NativeMount<H>[]=[]):NativeMount<H>{
  if(!Object.hasOwn(specific,kind))throw Error("Unsupported native view");
  if(kind==="scroll"&&children.length!==1)throw Error("A scroll view needs one content view");
  if(kind!=="view"&&kind!=="scroll"&&children.length)throw Error("Only native containers accept children");
  return (host,parent,owner,before)=>{
    const owned=createComponentOwner(owner);
    try{
      owned.run(()=>{
        const handle=host.create(kind);
        onDispose(()=>host.destroy(handle));
        for(const [name,value] of Object.entries(options.props??{})){validate(kind,name,value);host.set(handle,name,value);}
        for(const [name,read] of Object.entries(options.bindings??{}))effect(()=>{const value=read();validate(kind,name,value);host.set(handle,name,value);});
        for(const [event,callback] of Object.entries(options.events??{})){
          if(!callback)continue;
          if(event!=="press"&&event!=="change"||event==="press"&&kind!=="button"||event==="change"&&kind!=="input")throw Error("Unsupported native event");
          let enabled=true;
          const stop=host.listen(handle,event,incoming=>{
            if(!enabled||!owned.active||!incoming||incoming.type!==event)return;
            if(incoming.type==="change"&&typeof incoming.value!=="string")return;
            callback(incoming.type==="press"?{type:"press"}:{type:"change",value:incoming.value});
          });
          onDispose(()=>{enabled=false;stop();});
        }
        host.insert(parent,handle,before);
        onDispose(()=>host.remove(parent,handle));
        for(const child of children)child(host,handle,owned);
      });
    }catch(error){
      try{owned.dispose();}catch(cleanup){throw new AggregateError([error,cleanup],"Native mount and cleanup failed");}
      throw error;
    }
  };
}
export function nativeFragment<H>(children:readonly NativeMount<H>[]):NativeMount<H>{
  return (host,parent,owner,before)=>{for(const child of children)child(host,parent,owner,before);};
}
export function nativeChild<H,P>(setup:Component<P,NativeMount<H>>,props:Readonly<P>):NativeMount<H>{
  return (host,parent,owner,before)=>{
    const instance=instantiate(setup,props,owner);
    try{instance.output(host,parent,instance.owner,before);instance.commitMount();}catch(error){instance.dispose();throw error;}
  };
}
export function mountNative<H,P>(host:NativeHost<H>,root:H,setup:Component<P,NativeMount<H>>,props:Readonly<P>):()=>void{
  if(host.protocolVersion!==nativeProtocolVersion)throw Error("Unsupported native host protocol");
  const instance=instantiate(setup,props);
  try{instance.output(host,root,instance.owner);instance.commitMount();}
  catch(error){try{instance.dispose();}catch(cleanup){throw new AggregateError([error,cleanup],"Native root mount failed");}throw error;}
  return ()=>instance.dispose();
}

/**
 * Small keyed lists. Each row owns one wrapper and its subscriptions. Move a
 * retained row without losing input focus to a full component remount.
 */
export function nativeList<H,T>(
  items: () => readonly T[],
  keyOf: (item:T) => string,
  render: (read:()=>T) => NativeMount<H>
): NativeMount<H> {
  return (host, parent, owner, before) => {
    const list = createComponentOwner(owner);
    type Row = {handle:H; scope:ComponentOwner; item:Signal<T>};
    let rows = new Map<string,Row>();
    let order:string[] = [];
    const make = (value:T):Row => {
      const scope = createComponentOwner(list);
      try {
        return scope.run(() => {
          const item = signal(value);
          const handle = host.create("view");
          onDispose(() => host.destroy(handle));
          host.insert(parent,handle,before);
          onDispose(() => host.remove(parent,handle));
          render(item)(host,handle,scope);
          return {item,handle,scope};
        });
      } catch (error) { scope.dispose(); throw error; }
    };
    try {
      list.run(() => effect(() => {
        const values = items();
        const keys = values.map(keyOf);
        if (keys.some(k => !k || typeof k !== "string") || new Set(keys).size !== keys.length)
          throw Error("Native list keys must be unique nonempty strings");
        untrack(() => {
          const next = new Map<string,Row>();
          const added:Row[] = [];
          try {
            keys.forEach((key,i) => {
              let row = rows.get(key);
              if (!row) { row = make(values[i]); added.push(row); }
              next.set(key,row);
            });
          } catch (error) { added.forEach(row => row.scope.dispose()); throw error; }
          rows.forEach((row,key) => { if (!next.has(key)) row.scope.dispose(); });
          // New wrappers were appended in input order. Reconcile from the end
          // using only the native protocol's existing detach/insert operations.
          const actual = order.filter(key => next.has(key)).concat(keys.filter(key => !rows.has(key)));
          for (let i = keys.length - 1; i >= 0; i--) {
            const key = keys[i], row = next.get(key)!;
            if (actual[i] !== key) {
              host.remove(parent,row.handle);
              host.insert(parent,row.handle,i+1 < keys.length ? next.get(keys[i+1])!.handle : before);
              actual.splice(actual.indexOf(key),1);
              actual.splice(i,0,key);
            }
            row.item.set(values[i]);
          }
          rows = next;
          order = keys;
        });
      }));
    } catch (error) { list.dispose(); throw error; }
  };
}
