import {createServer} from "node:http";
import {readFile,readdir,writeFile} from "node:fs/promises";
import {resolve,join,extname} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {gzipSync,brotliCompressSync} from "node:zlib";
import {cpus,platform,arch,release,totalmem} from "node:os";
import {summarize} from "../statistics.mjs";
const tools=process.env.RIVUNEX_BROWSER_TOOLS;
if(!tools)throw Error("Set RIVUNEX_BROWSER_TOOLS");
const {chromium}=await import(pathToFileURL(join(resolve(tools),"node_modules/playwright/index.mjs")).href);
const output=process.argv[2];
if(!output)throw Error("Provide a new JSON report output path");
const samples=Number(process.env.RIVUNEX_BENCH_SAMPLES??15),warmups=5;
if(!Number.isInteger(samples)||samples<3||samples>100)throw Error("Invalid sample count");
const names=["rivunex","react","vue","svelte"],workloads=["mount","text","reverse"];
const dist=fileURLToPath(new URL("dist/",import.meta.url));
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,"http://localhost").pathname;
  if(!/^\/(rivunex|react|vue|svelte)\/(?:assets\/[A-Za-z0-9_.-]+\.js)?$/.test(path))throw Error("Invalid path");
  const relative=path.endsWith("/")?path.slice(1)+"index.html":path.slice(1);
  const body=await readFile(join(dist,relative));
  res.writeHead(200,{"content-type":extname(relative)===".js"?"text/javascript":"text/html"});res.end(body);
 }catch{res.writeHead(404);res.end();}
});
await new Promise((ok,fail)=>{server.once("error",fail);server.listen(0,"127.0.0.1",ok);});
const records=new Map(),versions={};
let browser;
try{
 browser=await chromium.launch({headless:true});
 const pages=new Map(),errors=[];
 for(const name of names){
  const page=await browser.newPage();page.on("pageerror",e=>errors.push(name+": "+e.message));
  await page.goto("http://127.0.0.1:"+server.address().port+"/"+name+"/");
  // Vite emits absolute asset paths by default; the build uses relative base.
  await page.waitForFunction(()=>typeof window.benchmark==="function");
  pages.set(name,page);
  versions[name]=name==="rivunex"?"workspace "+(process.env.GITHUB_SHA??"local"):JSON.parse(await readFile(new URL("../../node_modules/"+name+"/package.json",import.meta.url),"utf8")).version;
 }
 for(const workload of workloads){
  for(let round=-warmups;round<samples;round++){
   // Rotate execution order to reduce systematic warmup and thermal bias.
   const offset=(round+warmups)%names.length;
   for(const name of [...names.slice(offset),...names.slice(0,offset)]){
    const ms=await pages.get(name).evaluate(w=>window.benchmark(w),workload);
    if(!Number.isFinite(ms)||ms<0)throw Error("Invalid timing");
    if(round>=0){const key=name+"/"+workload;const list=records.get(key)??[];list.push(ms);records.set(key,list);}
   }
  }
 }
 if(errors.length)throw Error(errors.join("\n"));
 const results=[];
 for(const name of names){
  const assets=join(dist,name,"assets");let raw=0,gzip=0,brotli=0;
  for(const file of (await readdir(assets)).filter(x=>x.endsWith(".js"))){
   const bytes=await readFile(join(assets,file));raw+=bytes.length;gzip+=gzipSync(bytes).length;brotli+=brotliCompressSync(bytes).length;
  }
  results.push({framework:name,version:versions[name],bundle:{rawBytes:raw,gzipBytes:gzip,brotliBytes:brotli},workloads:workloads.map(workload=>({workload,operations:workload==="text"?100:1000,samplesMs:records.get(name+"/"+workload),ms:summarize(records.get(name+"/"+workload))}))});
 }
 const report={version:1,environment:{browser:browser.version(),node:process.version,os:platform(),release:release(),arch:arch(),cpu:cpus()[0]?.model,logicalCPUs:cpus().length,totalMemoryBytes:totalmem(),revision:process.env.GITHUB_SHA??null},configuration:{samples,warmups,rows:1000,updates:100,production:true,measurement:"DOM commit latency; excludes paint and page loading; per-update completion awaited"},results};
 await writeFile(output,JSON.stringify(report,null,2)+"\n",{flag:"wx"});console.log(JSON.stringify(report,null,2));
}finally{await browser?.close();await new Promise(ok=>server.close(ok));}
