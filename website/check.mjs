import assert from "node:assert/strict";
import {readFile,readdir} from "node:fs/promises";
import {resolve,join} from "node:path";
import {JSDOM} from "jsdom";
import {auditDOM} from "@rivunex/a11y";
const root=resolve(process.argv[2]??"website/dist");
async function walk(dir){const all=[];for(const entry of await readdir(dir,{withFileTypes:true})){const path=join(dir,entry.name);if(entry.isDirectory())all.push(...await walk(path));else if(entry.name.endsWith(".html"))all.push(path);}return all;}
assert.match(await readFile(join(root,"myc-platinum.svg"),"utf8"),/MYC\.dev/);
const pages=await walk(root);assert.equal(pages.length,16);
for(const path of pages){
 const dom=new JSDOM(await readFile(path,"utf8"));const doc=dom.window.document;
 assert.equal(doc.querySelectorAll("h1").length,1,path);assert.ok(doc.title);assert.ok(doc.querySelector('link[rel="canonical"]'));assert.ok(doc.querySelector('meta[name="description"]'));assert.equal(doc.querySelector('link[rel="stylesheet"]').getAttribute("href"),"/style.css");
 assert.ok(doc.querySelector('a[href="https://github.com/sponsors/akhi-ninja"]'));
 assert.ok(doc.querySelector('a[href="https://myc.dev/"]'));
 const report=auditDOM(doc);assert.equal(report.errors,0,JSON.stringify(report.findings));
 for(const anchor of doc.querySelectorAll("a[href]")){
  const href=anchor.getAttribute("href");
  if(href.startsWith("#"))assert.ok(doc.getElementById(href.slice(1)),href);
  else if(href.startsWith("/")){assert.ok(!href.startsWith("//"));await readFile(join(root,href,"index.html"));}
 }
 dom.window.close();
}
await readFile(join(root,"style.css"));assert.match(await readFile(join(root,"logo.svg"),"utf8"),/<svg\b/);await readFile(join(root,"sitemap.xml"));await readFile(join(root,"robots.txt"));
console.log("Verified",pages.length,"pages, internal navigation, basic SEO and preliminary accessibility checks");
