import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,rm,mkdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {element,text} from "@rivunex/runtime-server";
import {generateStaticSite,expandStaticRoutes,pageOutputPath} from "@rivunex/ssg";
import {writeStaticSite} from "@rivunex/ssg/node";
const origin="https://example.test";
test("generates complete HTML, escaped metadata, sitemap and robots",async()=>{
  const result=await generateStaticSite({origin,pages:[{path:"/",meta:{title:"Home <shop>"},render:()=>element("h1",{},[text("Hello")])},{path:"/about",render:async()=>text("About")} ]});
  assert.equal(result.pageCount,2);assert.deepEqual(result.files.map(f=>f.path),["index.html","about/index.html","sitemap.xml","robots.txt"]);
  assert.match(result.files[0].content,/<title>Home &lt;shop&gt;<\/title>/);assert.match(result.files[0].content,/<h1>Hello<\/h1>/);
  assert.match(result.files[2].content,/https:\/\/example.test\/about/);
  assert.match(result.files[3].content,/Sitemap: https:\/\/example.test\/sitemap.xml/);
});
test("explicit dynamic route expansion",()=>{
  const routes=[{path:"/products/:id",name:"product"},{path:"/products/new",name:"new"}];
  assert.equal(expandStaticRoutes(routes,[{name:"product",params:{id:"42"}}])[0].path,"/products/42");
  assert.throws(()=>expandStaticRoutes(routes,[{name:"product",params:{id:"new"}}]),/different route/);
});
test("rejects traversal, reserved names and output collisions before rendering",async()=>{
  for(const path of ["/../x","/%2e%2e/x","//evil.test","/a?x=1","/a//b","/CON","/a\\b"])assert.throws(()=>pageOutputPath(path));
  let renders=0;const render=()=>{renders++;return text("x");};
  for(const paths of [["/a","/A"],["/a","/a/index.html/b"],["/robots.txt"]])await assert.rejects(generateStaticSite({origin,pages:paths.map(path=>({path,render}))}),/static output/i);
  assert.equal(renders,0);
});
test("hydration markers and excluded sitemap entries",async()=>{
  const result=await generateStaticSite({origin,pages:[{path:"/private",render:()=>text("private"),noIndex:true,hydrate:true},{path:"/hidden",render:()=>text("hidden"),meta:{robots:"none"}}]});
  assert.match(result.files[0].content,/rv:root:1/);assert.match(result.files[0].content,/noindex, nofollow/);
  assert.doesNotMatch(result.files[2].content,/private|hidden/);
});
test("bounded concurrency preserves input order",async()=>{
  let active=0,max=0;
  const result=await generateStaticSite({origin,concurrency:2,pages:Array.from({length:5},(_,i)=>({path:"/p"+i,render:async()=>{max=Math.max(max,++active);await new Promise(r=>setTimeout(r,5));active--;return text(i);}}))});
  assert.equal(max,2);assert.equal(result.files[4].path,"p4/index.html");
});
test("render failures reject entire generation",async()=>{
  await assert.rejects(generateStaticSite({origin,pages:[{path:"/bad",render:()=>{throw new Error("bad");}}]}),/failed for \/bad/);
});
test("writer publishes new output without overwriting or traversal",async()=>{
  const root=await mkdtemp(join(tmpdir(),"rivunex-ssg-"));
  try{
    const dest=join(root,"site"),result=await generateStaticSite({origin,pages:[{path:"/",render:()=>text("Hello")}]});
    await writeStaticSite(result,dest);assert.match(await readFile(join(dest,"index.html"),"utf8"),/Hello/);
    await assert.rejects(writeStaticSite(result,dest),/exists/);
    await mkdir(join(root,"empty"));await assert.rejects(writeStaticSite(result,join(root,"empty")),/exists/);
    await assert.rejects(writeStaticSite({pageCount:0,files:[{path:"../outside",content:"bad",contentType:"text/plain"}]},join(root,"other")),/Invalid output/);
  }finally{await rm(root,{recursive:true,force:true});}
});
