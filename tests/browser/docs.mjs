import assert from "node:assert/strict";
import {readFile,readdir} from "node:fs/promises";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {audit} from "./accessibility.mjs";

const root=resolve(process.argv[2]);
const tools=resolve(process.env.RIVUNEX_BROWSER_TOOLS,"node_modules");
const {chromium}=await import(pathToFileURL(join(tools,"playwright/index.mjs")).href);
const files=new Map();
const pages=[];
for(const file of await readdir(root,{recursive:true})){
  if(!file.endsWith("index.html"))continue;
  const route="/"+file.replaceAll("\\","/").slice(0,-"index.html".length);
  pages.push(route);
  files.set(route,{contentType:"text/html; charset=utf-8",body:await readFile(join(root,file))});
}
assert.ok(pages.includes("/")&&pages.includes("/docs/releases/"));
for(const file of ["style.css","logo.svg","myc-platinum.svg"]){
  files.set("/"+file,{contentType:file.endsWith(".css")?"text/css":"image/svg+xml",body:await readFile(join(root,file))});
}
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({baseURL:"https://docs.test"});
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    const file=url.origin==="https://docs.test"&&files.get(url.pathname);
    return file?route.fulfill(file):route.abort();
  });
  for(const path of pages){
    await page.goto(path);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    assert.ok(await page.evaluate(()=>document.activeElement.id==="content"),"Skip link failed on "+path);
    for(const width of [320,1280]){
      await page.setViewportSize({width,height:740});
      const label=path+" at "+width+"px";
      assert.ok(await page.evaluate(()=>[document.documentElement,...document.querySelectorAll("pre")].every(
        node=>node.scrollWidth<=node.clientWidth+1)),label+" has horizontal overflow");
      const result=await audit(page,join(tools,"axe-core/axe.min.js"),label);
      if(result.manualReview.length)console.log(label,"manual accessibility review",JSON.stringify(result.manualReview));
    }
  }
  console.log("Verified skip links, reflow and accessibility on",pages.length,"documentation pages at two widths");
}finally{await browser.close();}
