import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {request as httpRequest} from "node:http";
import {startStudio} from "./server.mjs";
import {parseUXDocument} from "@rivunex/ux";
import {createUXEngine} from "@rivunex/ux/server";
const doc=parseUXDocument({version:1,title:"Test",subtitle:"Sample",theme:{background:"#ffffff",surface:"#ffffff",text:"#111111",muted:"#444444",accent:"#333333",onAccent:"#ffffff",radius:"medium",density:"comfortable"},sections:[{kind:"text",heading:"Fixture",body:"Illustrative"}]});
test("local studio serves client-safe source and only calls configured providers for same-origin JSON",async()=>{
  let calls=0,release;
  const client=createUXEngine({provider:"custom",model:"fixture",adapter:{async generate(){
    calls++;if(calls===2)await new Promise(resolve=>release=resolve);
    return {text:JSON.stringify(doc)};
  }}});
  const {server,origin}=await startStudio({port:0,engines:new Map([["openai",client]])});
  try{
    const get=await fetch(origin);assert.equal(get.status,200);assert.match(await get.text(),/Rivunex UX Studio/);
    const bundle=await (await fetch(origin+"/ux.js")).text();
    for(const marker of ["api.openai.com","api.anthropic.com","generativelanguage.googleapis.com","fixture-secret","OPENAI_API_KEY"])assert.ok(!bundle.includes(marker));
    assert.deepEqual(await (await fetch(origin+"/api/providers")).json(),["openai"]);
    const request=(data,headers={})=>fetch(origin+"/api/generate",{method:"POST",headers:{"content-type":"application/json",origin,...headers},body:JSON.stringify(data)});
    const payload={provider:"openai",prompt:"Design a dashboard"};
    assert.equal((await request(payload,{origin:"https://other.example"})).status,403);
    const badHost=await new Promise((resolve,reject)=>{
      const req=httpRequest(origin+"/api/generate",{method:"POST",headers:{host:"attacker.example",origin,"content-type":"application/json"}},res=>{res.resume();resolve(res.statusCode);});
      req.on("error",reject);req.end(JSON.stringify(payload));
    });
    assert.equal(badHost,403);
    assert.equal((await request({...payload,provider:"gemini"})).status,400);
    assert.equal((await request({...payload,apiKey:"secret"})).status,400);
    assert.equal((await request({...payload,prompt:"a".repeat(4001)})).status,400);
    assert.equal((await request({...payload,previous:{version:1}})).status,400);
    assert.equal(calls,0);
    const first=await request(payload);assert.equal(first.status,200);assert.deepEqual((await first.json()).document,doc);
    const second=request(payload);while(!release)await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal((await request(payload)).status,409);release();
    assert.equal((await second).status,200);assert.equal(calls,2);
  }finally{server.closeAllConnections();server.close();await once(server,"close");}
});

test("embedded studio switches sample layouts, revises theme, and exports without network access",async()=>{
  const {JSDOM}=await import("jsdom");
  const {buildStudio}=await import("./build.mjs");
  const {script}=await buildStudio();
  const dom=new JSDOM('<div id="rivunex-ux" data-mode="embedded"></div>',{runScripts:"outside-only",url:"https://docs.example.test"});
  const {window}=dom;
  let requests=0,downloaded,downloadName;
  window.fetch=async()=>{requests++;throw Error("Offline sample must not fetch");};
  window.URL.createObjectURL=blob=>{downloaded=blob;return "blob:https://docs.example.test/fixture";};
  window.URL.revokeObjectURL=()=>{};
  window.HTMLAnchorElement.prototype.click=function(){downloadName=this.download;};
  try{
    window.eval('"use strict";\n'+script);
    const root=window.document.querySelector("#rivunex-ux");
    const button=name=>[...root.querySelectorAll("button")].find(b=>b.textContent===name);
    const frame=root.querySelector("iframe");
    assert.equal(frame.getAttribute("sandbox"),"");assert.match(frame.srcdoc,/Project management/);assert.match(frame.srcdoc,/Active projects/);assert.match(frame.srcdoc,/Website redesign/);assert.ok(button("Project dashboard"));
    button("Product landing page").click();button("Generate UX").click();
    assert.match(frame.srcdoc,/Build better experiences/);assert.match(frame.srcdoc,/From idea to production/);
    button("Customer intake").click();button("Generate UX").click();
    assert.match(frame.srcdoc,/Customer intake/);assert.match(frame.srcdoc,/readonly/i);
    button("Mobile").click();assert.equal(button("Mobile").getAttribute("aria-pressed"),"true");assert.ok(frame.parentElement.classList.contains("ux-mobile"));
    root.querySelector('input[type="checkbox"]').click();
    const brief=root.querySelector("textarea");brief.value="dark compact";brief.dispatchEvent(new window.Event("input"));
    button("Generate UX").click();assert.match(frame.srcdoc,/#101524/);assert.match(frame.srcdoc,/Customer intake/);
    button("Download TSX").click();assert.equal(downloadName,"Experience.tsx");assert.ok(downloaded.size>0);
    assert.equal(requests,0);
  }finally{window.close();}
});
