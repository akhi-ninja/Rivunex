import {test} from "node:test";
import assert from "node:assert/strict";
import {createServer,json,type Middleware} from "@rivunex/server";
import {authenticate,principal,requireRoles,authorize,sameOrigin,cors,serializeCookie,securityHeaders,rateLimit,createMemoryRateStore} from "@rivunex/server/security";
const origin="https://example.test";
const req=(method="GET",headers:Record<string,string>={})=>new Request(origin+"/",{method,headers});
const app=(middleware:Middleware[])=>createServer({middleware,routes:[{method:"GET",path:"/",handler:c=>json(principal(c)?.id??"anonymous")},{method:"POST",path:"/",handler:()=>json("ok")}]});
test("authentication and role checks isolate request state",async()=>{
 const server=app([authenticate(c=>c.request.headers.get("authorization")==="Bearer test"?{id:"user",roles:["admin"]}:null),requireRoles("admin")]);
 assert.equal(await (await server.fetch(req("GET",{authorization:"Bearer test"}))).json(),"user");
 assert.equal((await server.fetch(req())).status,401);
 assert.equal((await app([authenticate(()=>({id:"user",roles:["viewer"]})),requireRoles("admin")]).fetch(req())).status,403);
 assert.equal((await app([authorize(()=>false)]).fetch(req())).status,403);
});
test("strict same-origin mutation policy",async()=>{
 const server=app([sameOrigin(origin)]);
 assert.equal((await server.fetch(req())).status,200);
 assert.equal((await server.fetch(req("POST"))).status,403);
 assert.equal((await server.fetch(req("POST",{origin:"https://evil.test"}))).status,403);
 assert.equal((await server.fetch(req("POST",{origin,"sec-fetch-site":"same-origin"}))).status,200);
});
test("CORS allowlist and credentials",async()=>{
 const server=app([cors({origins:[origin],credentials:true})]);
 const allowed=await server.fetch(req("GET",{origin}));assert.equal(allowed.headers.get("access-control-allow-origin"),origin);assert.equal(allowed.headers.get("access-control-allow-credentials"),"true");assert.match(allowed.headers.get("vary")!,/Origin/);
 const denied=await server.fetch(req("GET",{origin:"https://evil.test"}));assert.equal(denied.headers.get("access-control-allow-origin"),null);
});
test("CORS preflight validates method and headers",async()=>{
 const server=app([cors({origins:[origin],methods:["POST"],headers:["content-type"],maxAge:60})]);
 const headers={origin,"access-control-request-method":"POST","access-control-request-headers":"Content-Type"};
 const response=await server.fetch(req("OPTIONS",headers));assert.equal(response.status,204);assert.equal(response.headers.get("access-control-max-age"),"60");
 assert.equal((await server.fetch(req("OPTIONS",{...headers,"access-control-request-headers":"x-unknown"}))).status,403);
 assert.equal((await server.fetch(req("OPTIONS",{...headers,"access-control-request-method":"DELETE"}))).status,403);
});
test("cookie defaults and injection prevention",()=>{
 assert.equal(serializeCookie("__Host-session","a;b"),"__Host-session=a%3Bb; Path=/; SameSite=Lax; HttpOnly; Secure");
 assert.throws(()=>serializeCookie("session","x",{sameSite:"None",secure:false}));
 assert.throws(()=>serializeCookie("__Host-session","x",{path:"/admin"}));
 assert.throws(()=>serializeCookie("a\r\nb","x"));
 assert.throws(()=>serializeCookie("a","x",{path:"/; Domain=evil.test"}));
 assert.match(serializeCookie("session","",{maxAge:0}),/Max-Age=0/);
});
test("security headers are configurable",async()=>{
 const response=await app([securityHeaders({csp:"default-src 'self'",hsts:true})]).fetch(req());
 assert.equal(response.headers.get("content-security-policy"),"default-src 'self'");assert.equal(response.headers.get("x-frame-options"),"DENY");assert.equal(response.headers.get("strict-transport-security"),"max-age=31536000");
});
test("rate limits reset and isolate trusted keys",async()=>{
 let now=0;
 const server=app([rateLimit({limit:2,windowMs:1000,now:()=>now,key:c=>c.request.headers.get("x-test-key")??"a"})]);
 assert.equal((await server.fetch(req())).status,200);assert.equal((await server.fetch(req())).status,200);
 const blocked=await server.fetch(req());assert.equal(blocked.status,429);assert.equal(blocked.headers.get("retry-after"),"1");
 assert.equal((await server.fetch(req("GET",{"x-test-key":"b"}))).status,200);now=1000;assert.equal((await server.fetch(req())).status,200);
});
test("bounded store fails closed without resetting active limits",async()=>{
 const store=createMemoryRateStore(1);
 assert.equal((await store.consume("a",1,1000,0)).allowed,true);
 assert.equal((await store.consume("b",1,1000,0)).allowed,false);
 assert.equal((await store.consume("a",1,1000,0)).allowed,false);
 assert.equal((await store.consume("b",1,1000,1000)).allowed,true);
});
