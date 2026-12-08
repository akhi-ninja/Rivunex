import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {createServer,json,readJSON,readCookies,HTTPError,pageHandler,publicPageHandler} from "@rivunex/server";
import {createNodeServer} from "@rivunex/server/node";
import {text} from "@rivunex/runtime-server";
import {createRegenerator} from "@rivunex/ssg/isr";
const request=(path:string,init?:RequestInit)=>new Request("https://example.test"+path,init);
test("method and parameter dispatch, static priority and query",async()=>{
 const app=createServer({routes:[{method:"GET",path:"/items/:id",handler:c=>json({id:c.params.id,q:c.url.searchParams.get("q")})},{method:"GET",path:"/items/new",handler:()=>json("new")}]});
 assert.deepEqual(await (await app.fetch(request("/items/42?q=x"))).json(),{id:"42",q:"x"});
 assert.equal(await (await app.fetch(request("/items/new"))).json(),"new");
 assert.equal((await app.fetch(request("/missing"))).status,404);
 const wrong=await app.fetch(request("/items/42",{method:"POST"}));assert.equal(wrong.status,405);assert.equal(wrong.headers.get("allow"),"GET, HEAD, OPTIONS");
 assert.equal((await app.fetch(request("/items/42",{method:"OPTIONS"}))).status,204);
 const head=await app.fetch(request("/items/42",{method:"HEAD"}));assert.equal(head.status,200);assert.equal(await head.text(),"");
});
test("middleware onion order and request isolation",async()=>{
 const order:string[]=[];
 const app=createServer({middleware:[async(c,next)=>{order.push("before");c.state.set("value",c.url.pathname);const r=await next();order.push("after");return r;}],routes:[{method:"GET",path:"/:id",handler:c=>{order.push("handler");return json(c.state.get("value"));}}]});
 assert.equal(await (await app.fetch(request("/a"))).json(),"/a");assert.deepEqual(order,["before","handler","after"]);assert.equal(await (await app.fetch(request("/b"))).json(),"/b");
});
test("errors hide internal details and security defaults apply",async()=>{
 const app=createServer({routes:[{method:"GET",path:"/bad",handler:()=>{throw Error("secret");}},{method:"GET",path:"/denied",handler:()=>{throw new HTTPError(403,"Denied");}}]});
 const bad=await app.fetch(request("/bad"));assert.equal(bad.status,500);assert.doesNotMatch(await bad.text(),/secret/);assert.equal(bad.headers.get("cache-control"),"no-store");assert.equal(bad.headers.get("x-content-type-options"),"nosniff");assert.equal((await app.fetch(request("/denied"))).status,403);
});
test("double next is rejected",async()=>{
 const app=createServer({middleware:[async(_c,next)=>{await next();return next();}],routes:[{method:"GET",path:"/",handler:()=>json("ok")}]});
 assert.equal((await app.fetch(request("/"))).status,500);
});
test("JSON byte limit, type validation and cookies",async()=>{
 const app=createServer({routes:[{method:"POST",path:"/",handler:async c=>json({body:await readJSON(c.request,8),cookies:readCookies(c.request)})}]});
 const good=await app.fetch(request("/",{method:"POST",headers:{"content-type":"application/json",cookie:"a=1; a=2"},body:'{"x":1}'}));assert.deepEqual(await good.json(),{body:{x:1},cookies:{a:"1"}});
 for(const [body,type,status] of [["123456789","application/json",413],["{","application/json",400],["x","text/plain",415]] as const){assert.equal((await app.fetch(request("/",{method:"POST",headers:{"content-type":type},body}))).status,status);}
});
test("invalid encoded paths and duplicate routes",async()=>{
 const app=createServer({routes:[{method:"GET",path:"/:id",handler:()=>json("ok")}]});
 assert.equal((await app.fetch(request("/%2F"))).status,400);assert.equal((await app.fetch(request("/%ZZ"))).status,400);
 assert.throws(()=>createServer({routes:[{method:"GET",path:"/:x",handler:()=>json(1)},{method:"get",path:"/:y",handler:()=>json(2)}]}),/Duplicate/);
});
test("SSR and public ISR adapters",async()=>{
 const engine=createRegenerator({site:{origin:"https://example.test"},pages:[{path:"/catalog",revalidate:60,render:()=>text("Catalog")}]});
 const app=createServer({routes:[{method:"GET",path:"/",handler:pageHandler(()=>({mount:text("<hello>"),meta:{title:"Home"},hydrate:true}))},{method:"GET",path:"/catalog",handler:publicPageHandler(path=>engine.get(path))}]});
 const page=await app.fetch(request("/"));assert.match(await page.text(),/&lt;hello&gt;/);
 assert.equal((await app.fetch(request("/catalog"))).headers.get("x-rivunex-cache"),"miss");assert.equal((await app.fetch(request("/catalog"))).headers.get("x-rivunex-cache"),"fresh");
});
test("Node adapter streams response and preserves multiple cookies",async()=>{
 const app=createServer({routes:[{method:"POST",path:"/echo",handler:async c=>{const h=new Headers();h.append("set-cookie","a=1; Path=/");h.append("set-cookie","b=2; Path=/");return json(await readJSON(c.request),{headers:h});}}]});
 const server=createNodeServer(app,{origin:"http://127.0.0.1"});server.listen(0,"127.0.0.1");await once(server,"listening");
 try{const address=server.address();assert.ok(address&&typeof address!=="string");const response=await fetch("http://127.0.0.1:"+address.port+"/echo",{method:"POST",headers:{"content-type":"application/json"},body:'{"ok":true}'});assert.deepEqual(await response.json(),{ok:true});assert.equal(response.headers.getSetCookie().length,2);}
 finally{server.closeAllConnections();await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
});
