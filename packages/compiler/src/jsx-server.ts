import type {JSX as CommonJSX} from "./jsx-runtime.js";
export namespace JSX {
  export type Element=import("@rivunex/runtime-server").ServerMount;
  export type ElementType=keyof IntrinsicElements|((props:never)=>Element);
  export interface ElementChildrenAttribute {children:unknown;}
  export type IntrinsicElements=CommonJSX.IntrinsicElements;
}
