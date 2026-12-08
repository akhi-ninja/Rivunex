import {renderToString,renderHydratable,type ServerMount} from "@rivunex/runtime-server";
import {renderHead,type SEO} from "@rivunex/seo";
import type {RegenerationResult} from "@rivunex/ssg/isr";
import {html,type Handler,type RequestContext} from "./index.js";
export interface RenderPage {mount:ServerMount;meta?:SEO;hydrate?:boolean;status?:number;}
export function pageHandler(render:(context:RequestContext)=>RenderPage|Promise<RenderPage>):Handler{
  return async context=>{
    const page=await render(context);
    const body=(page.hydrate?renderHydratable:renderToString)(()=>page.mount,{});
    return html('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+renderHead(page.meta??{})+'</head><body><div id="app">'+body+'</div></body></html>',{status:page.status??200});
  };
}
/** Only use for explicitly public, request-independent content. */
export function publicPageHandler(get:(path:string)=>Promise<RegenerationResult>):Handler{
  return async context=>{
    const page=await get(context.url.pathname);
    return html(page.html,{headers:{"x-rivunex-cache":page.status}});
  };
}
