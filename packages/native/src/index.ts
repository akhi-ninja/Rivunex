import {createComponentOwner,instantiate,effect,onDispose,type Component,type ComponentOwner} from "@rivunex/core";
export const nativeProtocolVersion=1;
export type ViewKind="view"|"text"|"button"|"input";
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
const specific:Record<ViewKind,Set<string>>={view:new Set(),text:new Set(["text","variant","headingLevel"]),button:new Set(["text","disabled","tone"]),input:new Set(["value","disabled","inputType","required","invalid","error","label"])};
function validate(kind:ViewKind,name:string,value:NativeValue){
  if(!common.has(name)&&!specific[kind].has(name))throw Error("Unsupported native property: "+name);
  if(value!==null&&typeof value!=="string"&&typeof value!=="boolean"&&(typeof value!=="number"||!Number.isFinite(value)))throw Error("Native properties must be finite primitives");
}
export function nativeElement<H>(kind:ViewKind,options:NativeOptions={},children:readonly NativeMount<H>[]=[]):NativeMount<H>{
  if(!Object.hasOwn(specific,kind))throw Error("Unsupported native view");
  if(kind!=="view"&&children.length)throw Error("Only native containers accept children");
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
