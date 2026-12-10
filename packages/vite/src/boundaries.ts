import type {Plugin} from "vite";
export interface BoundaryOptions {
  /** Additional resolved module IDs or bare specifiers to deny in client graphs. */
  serverOnly?:(id:string)=>boolean;
  /** Additional resolved module IDs or bare specifiers to deny in SSR graphs. */
  clientOnly?:(id:string)=>boolean;
}
const serverPackages=/^@rivunex\/(?:server(?:\/(?!client$|contracts$).*)?|runtime-server(?:\/.*)?|ssg(?:\/.*)?|router\/server|ai\/server|ui\/server|(?:agents|mcp)(?:\/.*)?)$/;
const builtins=new Set("assert async_hooks buffer child_process cluster console constants crypto dgram diagnostics_channel dns domain events fs http http2 https inspector module net os path perf_hooks process punycode querystring readline repl stream string_decoder sys timers tls trace_events tty url util v8 vm wasi worker_threads zlib test sqlite".split(" "));
function normalize(id:string){return id.replace(/\\/g,"/").split(/[?#]/,1)[0];}
function packagePath(id:string):string{
  const marker="/node_modules/@rivunex/";
  const i=id.lastIndexOf(marker);
  if(i<0)return id;
  const parts=id.slice(i+marker.length).split("/");
  const name=parts[0],file=parts.at(-1)?.replace(/\.[cm]?[jt]sx?$/,"");
  return "@rivunex/"+name+(file&&file!=="index"?"/"+file:"");
}
export function boundaryViolation(id:string,ssr:boolean,options:BoundaryOptions={}):string|undefined{
  const path=normalize(id),pkg=packagePath(path);
  if(!ssr){
    if(path.startsWith("node:")||builtins.has(path.split("/")[0]))return "Node-only module";
    if(serverPackages.test(pkg)||/(?:^|\/)[^/]+\.server\.[cm]?[jt]sx?$/.test(path)||/(?:^|\/)server-only(?:\/|$)/.test(path)||options.serverOnly?.(path))return "Server-only module";
    // Workspace symlinks resolve to packages rather than node_modules.
    if(/\/packages\/(?:runtime-server|ssg|agents|mcp)\/(?:src|dist)\//.test(path)||/\/packages\/server\/(?:src|dist)\/(?!client\.|contracts\.)/.test(path)||/\/packages\/(?:router|ai|ui)\/(?:src|dist)\/server\./.test(path))return "Server-only workspace module";
  }else if(/(?:^|\/)[^/]+\.client\.[cm]?[jt]sx?$/.test(path)||/(?:^|\/)client-only(?:\/|$)/.test(path)||options.clientOnly?.(path))return "Client-only module";
}
export function runtimeBoundaries(options:BoundaryOptions={}):Plugin{
  const message=(id:string,reason:string)=>"RIV-BOUNDARY-001: "+reason+" cannot enter this runtime graph: "+id;
  return {
    name:"rivunex:runtime-boundaries",
    enforce:"pre",
    async resolveId(source,importer,resolveOptions){
      if(source.startsWith("\0"))return null;
      const ssr=resolveOptions.ssr===true;
      const reason=boundaryViolation(source,ssr,options);
      if(reason)this.error(message(source,reason));
      const resolved=await this.resolve(source,importer,{...resolveOptions,skipSelf:true});
      if(resolved){
        const violation=boundaryViolation(resolved.id,ssr,options);
        if(violation)this.error(message(resolved.id,violation));
      }
      return resolved;
    },
    transform(_source,id,transformOptions){
      const reason=boundaryViolation(id,transformOptions?.ssr===true,options);
      if(reason)this.error(message(id,reason));
      return null;
    }
  };
}
