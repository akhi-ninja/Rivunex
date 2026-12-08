import type {RouteState,Router} from "./index.js";
import {text,type ServerMount} from "@rivunex/runtime-server";
export type ServerRouteView=(state:RouteState,outlet:ServerMount)=>ServerMount;
export async function resolveServerView(router:Router,views:Readonly<Record<string,ServerRouteView>>,notFound:ServerMount=text("Page not found")):Promise<{status:number;mount:ServerMount}>{
  const result=await router.start();
  if(result.status!=="committed")return {status:403,mount:text("Navigation blocked")};
  const state=router.state();
  if(!state.match.name)return {status:404,mount:notFound};
  let outlet:ServerMount=()=> "";
  for(const route of [...state.match.matched].reverse()){
    if(!Object.hasOwn(views,route.name))continue;
    const child=outlet;outlet=owner=>views[route.name](state,child)(owner);
  }
  return {status:200,mount:outlet};
}
