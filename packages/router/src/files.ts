import {createMatcher,type RouteRecord} from "./index.js";
export interface FileRoute {readonly file:string;readonly name:string;readonly path:string;}
/** Convert an explicit, trusted build-time file list into deterministic page routes. */
export function fileRoutes(paths:readonly string[]):readonly FileRoute[]{
  const result:FileRoute[]=[];const signatures=new Set<string>();
  for(const file of [...paths].sort()){
    if(!/\.(?:tsx|jsx)$/.test(file))continue;
    if(file.startsWith("/")||file.includes("\\")||file.split("/").some(s=>!s||s==="."||s===".."))throw new Error("Invalid page file: "+file);
    const parts=file.replace(/\.(?:tsx|jsx)$/,"").split("/");
    if(parts.some(s=>s.startsWith("_")||s.startsWith(".")))continue;
    if(parts.at(-1)==="index")parts.pop();
    const segments=parts.map(part=>{
      const catchAll=/^\[\.\.\.([A-Za-z_][A-Za-z0-9_]*)\]$/.exec(part);
      if(catchAll)return "*"+catchAll[1];
      const param=/^\[([A-Za-z_][A-Za-z0-9_]*)\]$/.exec(part);
      if(param)return ":"+param[1];
      if(!/^[a-zA-Z0-9_-]+$/.test(part))throw new Error("Invalid page segment: "+part);
      return part;
    });
    const signature=segments.map(s=>s.startsWith(":")?":":s.startsWith("*")?"*":s).join("/");
    if(signatures.has(signature))throw new Error("Conflicting page route: "+file);
    signatures.add(signature);
    result.push(Object.freeze({file,name:"page:"+file,path:"/"+segments.join("/")}));
  }
  createMatcher(result);
  return Object.freeze(result);
}
export function createFileRouteRecords(paths:readonly string[]):readonly RouteRecord[]{
  return fileRoutes(paths).map(({name,path})=>Object.freeze({name,path}));
}
