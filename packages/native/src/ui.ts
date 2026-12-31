import {createUI,read,inputId,type UIBackend,type Space} from "@rivunex/ui";
import {nativeElement,type NativeMount} from "./index.js";
const spacing:Record<Space,number>={none:0,xs:4,sm:8,md:16,lg:24,xl:32};
/** Maps universal contracts to native semantic view kinds, not HTML. */
export function createNativeUI<H>():Readonly<UIBackend<NativeMount<H>>>{
  return createUI<NativeMount<H>>({
    Text:p=>nativeElement<H>("text",{props:{variant:p.variant??"body",headingLevel:p.variant==="heading"?p.level??2:null},bindings:{text:()=>read(p.value)}}),
    Button:p=>{
      if(p.type&&p.type!=="button")throw Error("Native forms require explicit submit/reset handling");
      return nativeElement<H>("button",{props:{tone:p.tone??"primary"},bindings:{text:()=>read(p.label),disabled:()=>read(p.disabled??false)},events:{press:()=>{if(!read(p.disabled??false))p.onPress?.();}}});
    },
    Input:p=>nativeElement<H>("input",{props:{testID:inputId(p.id),label:p.label,accessibilityLabel:p.label,inputType:p.type??"text",required:p.required??false},bindings:{value:()=>read(p.value),disabled:()=>read(p.disabled??false),invalid:()=>Boolean(read(p.error??"")),error:()=>read(p.error??"")},events:{change:event=>{if(event.type==="change"&&!read(p.disabled??false))p.onChange?.(event.value);}}}),
    Stack:p=>nativeElement<H>("view",{props:{direction:p.direction??"vertical",gap:spacing[p.gap??"md"],wrap:p.wrap??false}},p.children),
    Container:p=>nativeElement<H>("view",{props:{width:p.width??"wide",padding:16}},p.children),
    Card:p=>nativeElement<H>("view",{props:{accessibilityLabel:p.label??null,padding:16,borderRadius:12}},p.children),
    Theme:p=>nativeElement<H>("view",{bindings:{theme:()=>read(p.mode)}},p.children)
  });
}

/** A scroll host always has exactly one vertical content stack. */
export function nativeScroll<H>(children: readonly NativeMount<H>[], padding = 16, gap = 12): NativeMount<H> {
  return nativeElement<H>("scroll", {}, [
    nativeElement<H>("view", {props: {direction: "vertical", padding, gap}}, children)
  ]);
}

export function nativeImage<H>(asset: string, accessibilityLabel: string): NativeMount<H> {
  if (!accessibilityLabel.trim()) throw Error("Describe the native image");
  return nativeElement<H>("image", {props: {asset, accessibilityLabel}});
}
