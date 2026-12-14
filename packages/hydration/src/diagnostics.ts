import {untrack} from "@rivunex/core";

const hints = {
  "missing-node": "Check for missing server output or an incomplete stream.",
  "extra-node": "Check for extra whitespace, injected nodes or differing branches.",
  marker: "Compare server and client branch order, list keys and marker versions.",
  element: "Check tag names, SVG namespaces and browser-inserted wrappers.",
  text: "Compare initial data, locale and time formatting.",
  attribute: "Check the initial attributes on the server and client.",
  property: "Check the initial DOM property bindings.",
  unsupported: "Use an element and bindings supported by strict hydration.",
  timeout: "Check that the stream delivers the closing root marker before the deadline.",
  custom: "Inspect the custom hydration instruction that raised the mismatch."
} as const;

export interface HydrationDiagnostic {
  readonly reason: keyof typeof hints;
  /** Zero-based childNodes indices including comment markers. Null if unknown. */
  readonly path: readonly number[] | null;
  /** The selected policy, not the outcome of recovery. */
  readonly policy: "throw" | "remount";
}

export function formatHydrationDiagnostic(event:HydrationDiagnostic):string {
  const location=event.path===null ? "" : " at root"+event.path.map(i=>".childNodes["+i+"]").join("");
  return "Hydration "+event.reason+location+" ("+event.policy+"). "+hints[event.reason];
}

export interface Trace {
  root: Node;
  error?: Error;
  reason?: HydrationDiagnostic["reason"];
  path?: readonly number[] | null;
}

// Walk only on failure. Do not retain nodes or serialize marker contents.
export function locate(root:Node, parent:Node, node:Node|null):readonly number[] | null {
  const path:number[]=[];
  while(true){
    const index=node===null ? parent.childNodes.length : Array.prototype.indexOf.call(parent.childNodes,node);
    if(index<0)return null;
    path.push(index);
    if(parent===root)return Object.freeze(path.reverse());
    node=parent;
    if(!node.parentNode)return null;
    parent=node.parentNode;
  }
}

export function reportDiagnostic(
  callback:((event:HydrationDiagnostic)=>void | Promise<void>) | undefined,
  reason:HydrationDiagnostic["reason"],path:HydrationDiagnostic["path"],policy:HydrationDiagnostic["policy"]
):void {
  if(!callback)return;
  try {
    const result=untrack(()=>callback(Object.freeze({reason,path,policy})));
    if(result)void Promise.resolve(result).catch(()=>{});
  } catch { /* Debugging must not interrupt normal mismatch handling. */ }
}
