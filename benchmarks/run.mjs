import assert from "node:assert/strict";
import {performance} from "node:perf_hooks";
import {cpus,totalmem,platform,arch,release} from "node:os";
import {readFile,readdir,writeFile} from "node:fs/promises";
import {gzipSync,brotliCompressSync} from "node:zlib";
import {createRequire} from "node:module";
import {JSDOM} from "jsdom";
import {signal,computed,effect,batch} from "@rivunex/core";
import {createStore} from "@rivunex/store";
import * as DOM from "@rivunex/runtime-dom";
import * as SSR from "@rivunex/runtime-server";
import * as HYD from "@rivunex/hydration";
import {compile} from "@rivunex/compiler";
import {summarize,compareReports,checkCounterBudget} from "./statistics.mjs";

const require=createRequire(import.meta.url);
const args=process.argv.slice(2);
let samples=15,warmups=5,output,baseline,checkSize=false;
for(let i=0;i<args.length;i++){
  const flag=args[i];
  if(flag==="--check-size"){checkSize=true;continue;}
  const value=args[++i];
  if(flag==="--samples")samples=Number(value);
  else if(flag==="--warmups")warmups=Number(value);
  else if(flag==="--output"&&value)output=value;
  else if(flag==="--baseline"&&value)baseline=value;
  else throw Error("Unknown or incomplete argument: "+flag);
}
if(!Number.isInteger(samples)||samples<3||samples>100||!Number.isInteger(warmups)||warmups<0||warmups>50)throw Error("Invalid sample/warmup count");
const results=[];
function measure(name,operations,setup){
  const times=[];const heaps=[];
  for(let i=-warmups;i<samples;i++){
    const task=setup();
    try{
      const before=process.memoryUsage().heapUsed;
      const start=performance.now();
      task.run();
      const elapsed=performance.now()-start;
      const after=process.memoryUsage().heapUsed;
      task.verify();
      if(i>=0){times.push(elapsed);heaps.push(after-before);}
    }finally{task.dispose?.();}
  }
  results.push({name,operations,samplesMs:times,ms:summarize(times),heapDeltaBytes:summarize(heaps)});
}
measure("signal-write-effect",10000,()=>{
  const n=signal(0);let observed=-1;
  const stop=effect(()=>{observed=n();});
  return {run(){for(let i=1;i<=10000;i++)n.set(i);},verify(){assert.equal(observed,10000);},dispose:stop};
});
measure("computed-chain-read",10000,()=>{
  const n=signal(0),a=computed(()=>n()+1),b=computed(()=>a()*2);let value=0;
  return {run(){for(let i=1;i<=10000;i++){n.set(i);value=b();}},verify(){assert.equal(value,20002);},dispose(){b.dispose();a.dispose();}};
});
measure("batched-signal-updates",10000,()=>{
  const n=signal(0);let runs=0,observed=0;
  const stop=effect(()=>{runs++;observed=n();});
  return {run(){batch(()=>{for(let i=1;i<=10000;i++)n.set(i);});},verify(){assert.equal(runs,2);assert.equal(observed,10000);},dispose:stop};
});
measure("store-update-subscriber",10000,()=>{
  const store=createStore(()=>({count:0}));let count=0;
  const stop=store.subscribe(()=>{count=store.getState().count;});
  return {run(){for(let i=1;i<=10000;i++)store.setState({count:i});},verify(){assert.equal(count,10000);},dispose(){stop();store.destroy();}};
});
const rows=Array.from({length:1000},(_,id)=>({id,label:"Row "+id}));
const domRoot=()=>{const window=new JSDOM("<main></main>").window;return {window,root:window.document.querySelector("main")};};
measure("dom-mount-1000-rows",1000,()=>{
  const {window,root}=domRoot();let dispose;
  return {run(){dispose=DOM.mount(root,()=>DOM.element("ul",{},rows.map(row=>DOM.element("li",{},[DOM.text(row.label)]))),{});},verify(){assert.equal(root.querySelectorAll("li").length,1000);assert.equal(root.lastChild.lastChild.textContent,"Row 999");},dispose(){dispose?.();window.close();}};
});
measure("dom-reactive-text-updates",1000,()=>{
  const {window,root}=domRoot(),n=signal(0);
  const dispose=DOM.mount(root,()=>DOM.element("p",{},[DOM.text(()=>n())]),{});
  return {run(){for(let i=1;i<=1000;i++)n.set(i);},verify(){assert.equal(root.textContent,"1000");},dispose(){dispose();window.close();}};
});
measure("dom-keyed-reverse-1000-rows",1000,()=>{
  const {window,root}=domRoot(),items=signal(rows);
  const dispose=DOM.mount(root,()=>DOM.element("ul",{},[DOM.each(items,row=>row.id,row=>DOM.element("li",{},[DOM.text(()=>row().label)]))]),{});
  const original=root.querySelector("li");
  return {run(){items.set([...rows].reverse());},verify(){const list=root.querySelectorAll("li");assert.equal(list.length,1000);assert.equal(list[0].textContent,"Row 999");assert.equal(list[999],original);},dispose(){dispose();window.close();}};
});
measure("dom-keyed-refresh-1000-rows",1000,()=>{
  const {window,root}=domRoot(),items=signal(rows);
  const updated=rows.map(row=>({...row,label:row.id===500?"Updated":row.label}));
  const dispose=DOM.mount(root,()=>DOM.each(items,row=>row.id,
    row=>DOM.element("p",{},[DOM.text(()=>row().label)])),{});
  const original=root.querySelectorAll("p");
  return {
    run(){items.set(updated);},
    verify(){
      const current=root.querySelectorAll("p");
      assert.equal(current.length,rows.length);
      current.forEach((node,i)=>{
        assert.equal(node,original[i]);
        assert.equal(node.textContent,updated[i].label);
      });
    },
    dispose(){dispose();window.close();}
  };
});
measure("hydrated-keyed-refresh-1000-rows",1000,()=>{
  const {window,root}=domRoot(),items=signal(rows);
  const updated=rows.map(row=>({...row,label:row.id===500?"Updated":row.label}));
  const view=renderer=>renderer.each(items,row=>row.id,row=>
    renderer.element("p",{},[renderer.text(()=>row().label)]));
  root.innerHTML=SSR.renderHydratable(()=>view(SSR),{});
  const original=root.querySelectorAll("p");
  const dispose=HYD.hydrate(root,()=>view(HYD),{});
  return {
    run(){items.set(updated);},
    verify(){
      const current=root.querySelectorAll("p");
      assert.equal(current.length,rows.length);
      current.forEach((node,i)=>{
        assert.equal(node,original[i]);
        assert.equal(node.textContent,updated[i].label);
      });
    },
    dispose(){dispose();window.close();}
  };
});
measure("ssr-render-1000-rows",1000,()=>{
  let html="";
  return {run(){html=SSR.renderToString(()=>SSR.element("ul",{},rows.map(row=>SSR.element("li",{},[SSR.text(row.label)]))),{});},verify(){assert.equal((html.match(/<li>/g)||[]).length,1000);assert.ok(html.endsWith("<li>Row 999</li></ul>"));}};
});
measure("hydrate-1000-rows",1000,()=>{
  const {window,root}=domRoot();
  root.innerHTML=SSR.renderHydratable(()=>SSR.element("ul",{},rows.map(row=>SSR.element("li",{},[SSR.text(row.label)]))),{});
  const original=root.querySelector("li");let dispose;
  return {run(){dispose=HYD.hydrate(root,()=>HYD.element("ul",{},rows.map(row=>HYD.element("li",{},[HYD.text(row.label)]))),{});},verify(){assert.equal(root.querySelectorAll("li").length,1000);assert.equal(root.querySelector("li"),original);},dispose(){dispose?.();window.close();}};
});
const source="export const App=()=> <main>"+Array.from({length:100},(_,i)=>"<p>Row "+i+"</p>").join("")+"</main>";
measure("compiler-100-elements",100,()=>{
  let result;
  return {run(){result=compile(source,{sourceMap:false});},verify(){assert.ok(result.code);assert.equal(result.metadata.elements.length,101);}};
});
const bundleDir=new URL("../examples/vite-counter/dist/assets/",import.meta.url);
const bundles=[];
for(const name of (await readdir(bundleDir)).filter(n=>n.endsWith(".js")).sort()){
  const bytes=await readFile(new URL(name,bundleDir));
  bundles.push({name,rawBytes:bytes.length,gzipBytes:gzipSync(bytes).length,brotliBytes:brotliCompressSync(bytes).length});
}
assert.ok(bundles.length,"Build the production counter example first");
const bundleTotals=Object.fromEntries(["rawBytes","gzipBytes","brotliBytes"].map(key=>[
  key,bundles.reduce((sum,file)=>sum+file[key],0)
]));
const report={version:1,bundleTotals,environment:{node:process.version,v8:process.versions.v8,os:platform(),release:release(),arch:arch(),cpu:cpus()[0]?.model,logicalCPUs:cpus().length,totalMemoryBytes:totalmem(),jsdom:require("jsdom/package.json").version,revision:process.env.GITHUB_SHA??null},configuration:{samples,warmups,dom:"jsdom",bundle:"production vite-counter JavaScript assets"},results,bundles};
if(baseline)report.comparison=compareReports(JSON.parse(await readFile(baseline,"utf8")),report);
const json=JSON.stringify(report,null,2)+"\n";
if(output)await writeFile(output,json,{flag:"wx"});
console.log(json);
if(checkSize)checkCounterBudget(bundleTotals);
