import { compile, type CompileOptions } from "@rivunex/compiler";
import type { Plugin } from "vite";
export {runtimeBoundaries,boundaryViolation,type BoundaryOptions} from "./boundaries.js";

export type RivunexTarget = NonNullable<CompileOptions["target"]>;
export interface RivunexOptions {
  /** Browser modules default to direct DOM rendering. */
  clientTarget?: "dom" | "hydration";
  /** Opt into native Vite HMR propagation for explicit hot boundaries. */
  hmr?: "reload" | "explicit";
  /** Override per-module target, e.g. separate hydration entry graphs. */
  targetFor?: (id:string, ssr:boolean)=>RivunexTarget | undefined;
  include?: (id:string)=>boolean;
  exclude?: (id:string)=>boolean;
}
function sourcePath(id:string):string { return id.split(/[?#]/,1)[0].replace(/\\/g,"/"); }
function matches(id:string,options:RivunexOptions):boolean {
  if(id.startsWith("\0")||/[?&](?:raw|url|worker|sharedworker|inline)(?:[=&]|$)/.test(id))return false;
  const path=sourcePath(id);
  return /\.[jt]sx$/i.test(path)&&!path.includes("/node_modules/")&&!options.exclude?.(path)&&(options.include?.(path)??true);
}
/** Compile TSX before Vite's normal JS transformation. */
export function rivunex(options:RivunexOptions={}):Plugin {
  return {
    name:"rivunex",
    enforce:"pre",
    transform(source,id,transformOptions){
      if(!matches(id,options))return null;
      const fileName=sourcePath(id);
      const ssr=transformOptions?.ssr===true;
      const target=options.targetFor?.(fileName,ssr)??(ssr?"server":options.clientTarget??"dom");
      const result=compile(source,{fileName,target,sourceMap:true});
      for(const diagnostic of result.diagnostics){
        if(diagnostic.severity==="warning")this.warn({message:diagnostic.code+": "+diagnostic.message,id:fileName,pos:diagnostic.start});
      }
      if(result.code===null){
        const error=result.diagnostics.find(d=>d.severity==="error");
        this.error({message:error?error.code+": "+error.message:"Rivunex compilation failed",id:fileName,pos:error?.start??0});
      }
      return {code:result.code.replace(/\n?\/\/# sourceMappingURL=[^\n]*\s*$/,""),map:result.map?JSON.parse(result.map):null};
    },
    handleHotUpdate(context){
      if(!matches(context.file,options))return;
      if(options.hmr==="explicit")return;
      // Conservative reload: component ownership/state migration is not implemented.
      context.server.ws.send({type:"full-reload",path:"*"});
      return [];
    }
  };
}
export default rivunex;
