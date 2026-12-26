import assert from "node:assert/strict";
import {test} from "node:test";
import {readFile} from "node:fs/promises";
import {JSDOM} from "jsdom";

function until(check,timeout=3000){
  const end=Date.now()+timeout;
  return new Promise((resolve,reject)=>{
    function poll(){
      if(check())resolve();
      else if(Date.now()>end)reject(new Error("Timed out waiting for the demo"));
      else setTimeout(poll,20);
    }
    poll();
  });
}

test("built generative UI demo renders, replaces and cancels registered dashboards",async t=>{
  const html=await readFile(new URL("./dist/index.html",import.meta.url),"utf8");
  const dom=new JSDOM(html,{url:"https://demo.invalid/"});
  const document=dom.window.document;
  const bindings={document,MutationObserver:dom.window.MutationObserver};
  const previous=Object.fromEntries(Object.keys(bindings).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  for(const [key,value] of Object.entries(bindings))Object.defineProperty(globalThis,key,{configurable:true,value});
  t.after(()=>{
    dom.window.close();
    for(const [key,descriptor] of Object.entries(previous)){
      if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];
    }
  });
  const bundle=document.querySelector('script[type="module"]').getAttribute("src");
  assert.match(bundle,/^\/assets\/[a-zA-Z0-9_-]+\.js$/);
  await import(new URL("./dist"+bundle,import.meta.url).href);
  const dashboard=document.querySelector(".dashboard");
  const status=()=>document.querySelector('[role="status"]').textContent;
  const click=label=>[...document.querySelectorAll("button")].find(b=>b.textContent===label).click();

  await until(()=>status().includes("5 registered"));
  assert.match(dashboard.textContent,/\$42,800/);
  assert.equal(dashboard.querySelectorAll("progress").length,3);
  assert.equal(dashboard.querySelectorAll("article").length,5);
  click("Support queue");
  await until(()=>status().includes("5 registered")&&dashboard.textContent.includes("Open tickets"));
  assert.doesNotMatch(dashboard.textContent,/Revenue by channel/);
  assert.match(document.querySelector("pre").textContent,/"version": 1/);

  click("Inventory snapshot");click("Stop");
  await until(()=>status()==="Request stopped");
  await new Promise(resolve=>setTimeout(resolve,300));
  assert.equal(dashboard.querySelectorAll("article").length,0);
  // Replacing a still-running request must not mount its later result.
  click("Sales overview");click("Inventory snapshot");
  await until(()=>status().includes("5 registered")&&dashboard.textContent.includes("Low stock"));
  assert.doesNotMatch(dashboard.textContent,/Revenue by channel/);
  assert.equal(dashboard.querySelectorAll("progress").length,4);
});
