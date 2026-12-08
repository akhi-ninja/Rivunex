import {escapeHTML,renderToString,renderHydratable,type ServerMount} from "@rivunex/runtime-server";
import {canonicalURL,mergeSEO,renderHead,renderJSONLD,renderSitemap,renderRobots,type SEO} from "@rivunex/seo";
import {createMatcher,type RouteRecord,type RouteMatch} from "@rivunex/router";

export interface StaticPage {
  readonly path:string;
  readonly render:()=>ServerMount|Promise<ServerMount>;
  readonly meta?:SEO;
  readonly structuredData?:unknown;
  readonly hydrate?:boolean;
  readonly noIndex?:boolean;
  readonly lastModified?:string;
}
export interface StaticOptions {
  readonly origin:string;
  readonly pages:readonly StaticPage[];
  readonly defaults?:SEO;
  readonly lang?:string;
  readonly concurrency?:number;
  readonly robots?:{allow?:readonly string[];disallow?:readonly string[]};
}
export interface StaticFile {readonly path:string;readonly content:string;readonly contentType:string;}
export interface StaticResult {readonly files:readonly StaticFile[];readonly pageCount:number;}
/** Conservative portable output paths; intentionally reject encoded, ambiguous and reserved segments. */
export function normalizeStaticPath(input:string):string {
  if(!input.startsWith("/")||input.startsWith("//")||/[?#%\\\u0000-\u0020\u007f]/.test(input))throw new Error("Invalid static path: "+input);
  const path=input==="/"?"/":input.replace(/\/$/,"");
  for(const segment of path.slice(1).split("/")){
    if(path==="/")break;
    if(!/^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(segment)||segment.endsWith(".")||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(segment))throw new Error("Invalid static path segment: "+segment);
  }
  return path;
}
export function pageOutputPath(path:string):string{
  const normalized=normalizeStaticPath(path);
  return normalized==="/"?"index.html":normalized.slice(1)+"/index.html";
}
export interface RouteExpansion {name:string;params?:Readonly<Record<string,string>>;}
/** Enumerate static paths explicitly; never guess dynamic parameter values. */
export function expandStaticRoutes(routes:readonly RouteRecord[],entries:readonly RouteExpansion[]):readonly {path:string;match:RouteMatch}[]{
  const matcher=createMatcher(routes);
  return Object.freeze(entries.map(entry=>{
    const path=normalizeStaticPath(matcher.href(entry.name,entry.params));
    const match=matcher.match(path);
    if(match.name!==entry.name)throw new Error("Expanded route resolves to a different route: "+path);
    return Object.freeze({path,match});
  }));
}
function validateOrigin(input:string):string{
  const url=new URL(input);
  if(!["http:","https:"].includes(url.protocol)||url.username||url.password||url.pathname!=="/"||url.search||url.hash)throw new Error("Expected HTTP(S) site origin");
  return url.origin;
}
export async function generateStaticSite(options:StaticOptions):Promise<StaticResult>{
  const origin=validateOrigin(options.origin),lang=options.lang??"en";
  if(!/^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/.test(lang))throw new Error("Invalid document language");
  const concurrency=options.concurrency??4;
  if(!Number.isInteger(concurrency)||concurrency<1||concurrency>32)throw new Error("Invalid generation concurrency");
  const seen=new Set<string>(["sitemap.xml","robots.txt"]);
  const pages=options.pages.map(page=>{
    const path=normalizeStaticPath(page.path),output=pageOutputPath(path);
    const key=output.toLowerCase();
    if(seen.has(key))throw new Error("Duplicate static output: "+output);
    seen.add(key);return {page,path,output};
  });
  // Reject file/directory collisions (e.g. /a and /a/index.html/b).
  for(const file of seen){const parts=file.split("/");for(let i=1;i<parts.length;i++)if(seen.has(parts.slice(0,i).join("/")))throw new Error("Conflicting static output: "+file);}
  const results:StaticFile[]=new Array(pages.length);
  const sitemap:({url:string;lastModified?:string}|undefined)[]=new Array(pages.length);
  let next=0,failed=false;let failure:unknown;
  async function worker(){
    while(!failed){
      const index=next++;if(index>=pages.length)return;
      const {page,path,output}=pages[index];
      try{
        const canonical=canonicalURL(origin,path);
        const meta=mergeSEO(options.defaults??{},{canonical},page.meta??{},page.noIndex?{robots:"noindex, nofollow"}:{});
        const body=await page.render();
        const html=(page.hydrate?renderHydratable:renderToString)(()=>body,{});
        const head=renderHead(meta)+(page.structuredData===undefined?"":"\n"+renderJSONLD(page.structuredData));
        results[index]=Object.freeze({path:output,contentType:"text/html; charset=utf-8",content:'<!doctype html>\n<html lang="'+escapeHTML(lang)+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">\n'+head+'\n</head><body><div id="app">'+html+'</div></body></html>\n'});
        if(!page.noIndex&&!/(?:^|[,\s])(?:noindex|none)(?:$|[,\s])/i.test(meta.robots??""))sitemap[index]={url:canonical,lastModified:page.lastModified};
      }catch(error){if(!failed){failed=true;failure=new Error("Static generation failed for "+path,{cause:error});}}
    }
  }
  await Promise.all(Array.from({length:Math.min(concurrency,pages.length)},()=>worker()));
  if(failed)throw failure;
  const files=[...results,{path:"sitemap.xml",content:renderSitemap(sitemap.filter((entry):entry is NonNullable<typeof entry>=>entry!==undefined)),contentType:"application/xml; charset=utf-8"},{path:"robots.txt",content:renderRobots({...options.robots,sitemap:canonicalURL(origin,"/sitemap.xml")}),contentType:"text/plain; charset=utf-8"}];
  return Object.freeze({files:Object.freeze(files.map(file=>Object.freeze(file))),pageCount:pages.length});
}
