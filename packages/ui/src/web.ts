import {createUI,read,inputId,textTag,type UIBackend,type Readable} from "./index.js";
type Attributes=Readonly<Record<string,unknown>>;
type Bindings=Readonly<Record<string,()=>unknown>>;
interface WebHost<M>{
  element(tag:string,options:{attrs?:Attributes;bindings?:Bindings;events?:Readonly<Record<string,(event:Event)=>void>>},children?:readonly M[]):M;
  text(value:()=>string):M;
}
const value=<T>(input:Readable<T>)=>()=>read(input);
export function webUI<M>(host:WebHost<M>):Readonly<UIBackend<M>>{
  const {element:e,text:t}=host;
  return createUI<M>({
    Text:p=>e(textTag(p),{attrs:{class:"rv-text rv-text--"+(p.variant??"body")}},[t(value(p.value))]),
    Button:p=>e("button",{attrs:{class:"rv-button rv-button--"+(p.tone??"primary"),type:p.type??"button"},bindings:{disabled:()=>read(p.disabled??false)},events:{click:()=>{if(!read(p.disabled??false))p.onPress?.();}}},[t(value(p.label))]),
    Input:p=>{
      const id=inputId(p.id),error=()=>read(p.error??"");
      const control=e("input",{attrs:{class:"rv-input",id,type:p.type??"text",required:p.required??false},bindings:{value:value(p.value),disabled:()=>read(p.disabled??false),"aria-invalid":()=>Boolean(error()),"aria-describedby":()=>error()?id+"-error":null},events:{input:event=>{if(!read(p.disabled??false))p.onChange?.((event.target as HTMLInputElement).value);}}});
      return e("div",{attrs:{class:"rv-field"}},[
        e("label",{attrs:{htmlFor:id,class:"rv-label"}},[t(()=>p.label)]),control,
        e("p",{attrs:{id:id+"-error",class:"rv-error","aria-live":"polite"},bindings:{hidden:()=>!error()}},[t(error)])
      ]);
    },
    Stack:p=>e("div",{attrs:{class:"rv-stack rv-stack--"+(p.direction??"vertical")+" rv-gap--"+(p.gap??"md")+(p.wrap?" rv-stack--wrap":"")}},p.children),
    Container:p=>e("div",{attrs:{class:"rv-container rv-container--"+(p.width??"wide")}},p.children),
    Card:p=>e(p.label?"section":"div",{attrs:{class:"rv-card","aria-label":p.label}},p.children),
    Theme:p=>e("div",{attrs:{class:"rv-theme"},bindings:{"data-rv-theme":value(p.mode)}},p.children)
  });
}
