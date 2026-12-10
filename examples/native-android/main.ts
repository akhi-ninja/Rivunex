import {signal} from "@rivunex/core";
import {mountNative,type NativeHost} from "@rivunex/native";
import {createNativeUI} from "@rivunex/native/ui";
declare const rivunexHost:NativeHost<number>;
declare const rivunexRoot:number;
const ui=createNativeUI<number>();
const dispose=mountNative(rivunexHost,rivunexRoot,()=>{
  const count=signal(0);
  return ui.Theme({mode:"light",children:[ui.Stack({gap:"lg",children:[
    ui.Text({value:"Rivunex native Android",variant:"heading",level:1}),
    ui.Text({value:()=> "Count: "+count()}),
    ui.Button({label:"Increment",onPress:()=>count.update(n=>n+1)})
  ]})]});
},{});
Object.assign(globalThis,{rivunexDispose:dispose});
