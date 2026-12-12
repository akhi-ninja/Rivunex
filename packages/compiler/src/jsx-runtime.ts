/** TypeScript JSX namespace for the compiler-driven Rivunex JSX subset.
 * JSX must be preserved and lowered by the Rivunex compiler, not executed by this module.
 */
export namespace JSX {
  export type Element = import("@rivunex/runtime-dom").DOMMount;
  export interface ElementChildrenAttribute { children: unknown; }
  export type ElementType = keyof IntrinsicElements | ((props: never)=>Element);
  type Primitive = string|number|boolean|null|undefined;
  type Attribute = Primitive;
  type EventHandler<E extends Event> = (event:E)=>void;
  type DataAttributes = {[K in `data-${string}`]?: Attribute};
  type ARIAAttributes = {[K in `aria-${string}`]?: Attribute};
  type Common = DataAttributes & ARIAAttributes & {
    id?:string;class?:string;className?:string;title?:string;role?:string;
    hidden?:boolean;tabIndex?:number;lang?:string;dir?:"ltr"|"rtl"|"auto";
    children?:unknown;
    onClick?:EventHandler<MouseEvent>;onDoubleClick?:never;
    onDblClick?:EventHandler<MouseEvent>;
    onKeyDown?:EventHandler<KeyboardEvent>;onKeyUp?:EventHandler<KeyboardEvent>;
    onInput?:EventHandler<Event>;onChange?:EventHandler<Event>;
    onFocus?:EventHandler<FocusEvent>;onBlur?:EventHandler<FocusEvent>;
    onSubmit?:EventHandler<SubmitEvent>;
    onPointerDown?:EventHandler<PointerEvent>;onPointerUp?:EventHandler<PointerEvent>;
    onMouseEnter?:EventHandler<MouseEvent>;onMouseLeave?:EventHandler<MouseEvent>;
  };
  type RefProps<T> = {ref?: ((node:T|null)=>void) | {current:T|null} | null};
  type HTMLProps<K extends keyof HTMLElementTagNameMap> = Common & RefProps<HTMLElementTagNameMap[K]> & (
    K extends "a" ? {href?:string;target?:string;rel?:string;download?:string|boolean} :
    K extends "img" ? {src?:string;alt?:string;width?:number|string;height?:number|string;loading?:"lazy"|"eager"} :
    K extends "button" ? {type?:"button"|"submit"|"reset";disabled?:boolean;name?:string;value?:string} :
    K extends "input" ? {type?:string;name?:string;value?:string|number;checked?:boolean;disabled?:boolean;required?:boolean;placeholder?:string;min?:number|string;max?:number|string;step?:number|string;readOnly?:boolean;multiple?:boolean;autoComplete?:string} :
    K extends "form" ? {action?:string;method?:"get"|"post"|"dialog";noValidate?:boolean;encType?:string} :
    K extends "label" ? {htmlFor?:string;for?:string} :
    K extends "textarea" ? {name?:string;value?:string;rows?:number;cols?:number;disabled?:boolean;required?:boolean;readOnly?:boolean;placeholder?:string} :
    K extends "select" ? {name?:string;value?:string;disabled?:boolean;required?:boolean;multiple?:boolean} :
    K extends "option" ? {value?:string|number;selected?:boolean;disabled?:boolean;label?:string} :
    K extends "ol" ? {start?:number;reversed?:boolean} :
    K extends "td"|"th" ? {colSpan?:number;rowSpan?:number;scope?:string} :
    {}
  );
  type SVGProps = Common & {viewBox?:string;width?:number|string;height?:number|string;fill?:string;stroke?:string;"stroke-width"?:number|string;d?:string;x?:number|string;y?:number|string;cx?:number|string;cy?:number|string;r?:number|string;rx?:number|string;ry?:number|string;x1?:number|string;x2?:number|string;y1?:number|string;y2?:number|string;points?:string;transform?:string;opacity?:number|string};
  type Blocked = "script"|"iframe"|"object"|"embed"|"base"|"link"|"meta"|"style";
  export type IntrinsicElements = {[K in Exclude<keyof HTMLElementTagNameMap,Blocked>]:HTMLProps<K>} &
    {[K in Exclude<keyof SVGElementTagNameMap,keyof HTMLElementTagNameMap|Blocked>]:SVGProps & RefProps<SVGElementTagNameMap[K]>};
}
