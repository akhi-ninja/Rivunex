import * as server from "@rivunex/runtime-server";
import {sessions,calendar} from "./schedule.mjs";
import {planner} from "./view.mjs";

export function schedule({url}){
  const format=url.searchParams.get("format");
  if(format==="json")return Response.json({date:"2027-05-14",timezone:"America/New_York",sessions});
  if(format==="ics"){
    const data=calendar((url.searchParams.get("ids")??"").split(","));
    if(!data)return Response.json({error:"Select valid, distinct sessions."},{status:400});
    return new Response(data,{headers:{"content-type":"text/calendar; charset=utf-8","content-disposition":'attachment; filename="rivunex-demo.ics"'}});
  }
  if(format!==null)return Response.json({error:"Unknown format"},{status:400});
  const body=server.renderHydratable(planner(server).page,{});
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Rivunex Summit · Demo planner</title><link rel="stylesheet" href="/style.css">
<script type="module" src="/client.js"></script></head><body><div id="app">${body}</div></body></html>`,{headers:{"content-type":"text/html; charset=utf-8"}});
}
