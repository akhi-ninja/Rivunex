/** Platform-neutral component contracts. The renderer is selected explicitly. */
export type Readable<T>=T|(()=>T);
export type Tone="primary"|"neutral"|"danger";
export type Space="none"|"xs"|"sm"|"md"|"lg"|"xl";
export type ThemeMode="light"|"dark";
export interface ThemeTokens {
  readonly surface:string;readonly text:string;readonly primary:string;readonly onPrimary:string;
  readonly danger:string;readonly onDanger:string;readonly border:string;readonly focus:string;
}
export const themes:Readonly<Record<ThemeMode,ThemeTokens>>=Object.freeze({
  light:Object.freeze({surface:"#ffffff",text:"#172033",primary:"#174eb6",onPrimary:"#ffffff",danger:"#b42318",onDanger:"#ffffff",border:"#667085",focus:"#174eb6"}),
  dark:Object.freeze({surface:"#172033",text:"#f4f6fa",primary:"#91b8ff",onPrimary:"#101828",danger:"#fda29b",onDanger:"#301010",border:"#aab4c6",focus:"#91b8ff"})
});
export interface TextProps {readonly value:Readable<string>;readonly variant?:"body"|"caption"|"heading";readonly level?:1|2|3|4|5|6;}
export interface ButtonProps {readonly label:Readable<string>;readonly tone?:Tone;readonly disabled?:Readable<boolean>;readonly onPress?:()=>void;readonly type?:"button"|"submit"|"reset";}
export interface InputProps {readonly id:string;readonly label:string;readonly value:Readable<string>;readonly onChange?:(value:string)=>void;readonly disabled?:Readable<boolean>;readonly required?:boolean;readonly type?:"text"|"email"|"password"|"search"|"tel";readonly error?:Readable<string>;}
export interface StackProps<M> {readonly children:readonly M[];readonly direction?:"vertical"|"horizontal";readonly gap?:Space;readonly wrap?:boolean;}
export interface ContainerProps<M>{readonly children:readonly M[];readonly width?:"narrow"|"wide"|"fluid";}
export interface CardProps<M>{readonly children:readonly M[];readonly label?:string;}
export interface ThemeProps<M>{readonly mode:Readable<ThemeMode>;readonly children:readonly M[];}
export interface UIBackend<M>{
  Text(props:TextProps):M;Button(props:ButtonProps):M;Input(props:InputProps):M;
  Stack(props:StackProps<M>):M;Container(props:ContainerProps<M>):M;Card(props:CardProps<M>):M;Theme(props:ThemeProps<M>):M;
}
export function createUI<M>(backend:UIBackend<M>):Readonly<UIBackend<M>>{return Object.freeze({...backend});}
export function read<T>(value:Readable<T>):T{return typeof value==="function"?(value as ()=>T)():value;}
export function inputId(value:string):string{
  if(!/^[A-Za-z][A-Za-z0-9_-]{0,127}$/.test(value))throw Error("Expected a stable accessible input ID");
  return value;
}
export function textTag(props:TextProps):string{return props.variant==="heading"?"h"+(props.level??2):"p";}
