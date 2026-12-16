import assert from "node:assert/strict";
import {readFile,readdir} from "node:fs/promises";
import {resolve,join} from "node:path";
import {files,starterPath} from "./quickstart.mjs";
import {webNames} from "../scripts/web-core.mjs";
import {unzipSync,strFromU8} from "fflate";
import {JSDOM} from "jsdom";
import {auditDOM} from "@rivunex/a11y";
const root=resolve(process.argv[2]??"website/dist");
async function walk(dir){const all=[];for(const entry of await readdir(dir,{withFileTypes:true})){const path=join(dir,entry.name);if(entry.isDirectory())all.push(...await walk(path));else if(entry.name.endsWith(".html"))all.push(path);}return all;}
assert.match(await readFile(join(root,"myc-platinum.svg"),"utf8"),/MYC\.dev/);
const archive=unzipSync(await readFile(join(root,starterPath)));
assert.deepEqual(Object.keys(archive).sort(),Object.keys(files).map(name=>"rivunex-starter/"+name).sort());
for(const [name,source] of Object.entries(files)){
 assert.equal(strFromU8(archive["rivunex-starter/"+name]),source,name);
}
const app=JSON.parse(files["package.json"]);
assert.equal(app.private,true);
assert.deepEqual(app.scripts,{dev:"vite",build:"tsc --noEmit && vite build",preview:"vite preview"});
const sourcePrefix="https://github.com/akhi-ninja/Rivunex/blob/";
const revision=process.env.VERCEL_GIT_COMMIT_SHA;
const sources=new Set();
const pages=await walk(root);assert.equal(pages.length,16);
for(const path of pages){
 const dom=new JSDOM(await readFile(path,"utf8"));const doc=dom.window.document;
 assert.equal(doc.querySelectorAll("h1").length,1,path);assert.ok(doc.title);assert.ok(doc.querySelector('link[rel="canonical"]'));assert.ok(doc.querySelector('meta[name="description"]'));assert.equal(doc.querySelector('link[rel="stylesheet"]').getAttribute("href"),"/style.css");
 assert.ok(doc.querySelector('a[href="https://github.com/sponsors/akhi-ninja"]'));
 assert.ok(doc.querySelector('a[href="https://myc.dev/"]'));
 assert.doesNotMatch(doc.body.textContent,/publication (?:is )?pending|alpha publication is in progress/i);
 assert.ok(doc.querySelector('script[src="/docs.js"][defer]'));
 const isAI=path===join(root,"docs/ai/index.html");
 assert.equal(Boolean(doc.querySelector('script[src="/chat.js"][type="module"]')),isAI);
 assert.equal(Boolean(doc.querySelector('link[href="/chat.css"]')),isAI);
 assert.equal(Boolean(doc.querySelector('#rivunex-chat[data-mode="embedded"]')),isAI);
 if(isAI)assert.ok([...doc.querySelectorAll("pre code")].some(node=>node.textContent==="npm install @rivunex/ai@1.1.0"));
 if(path===join(root,"docs/getting-started/index.html")){
   assert.equal(doc.querySelector("a[download]")?.getAttribute("href"),"/"+starterPath);
   const snippets=[...doc.querySelectorAll("pre code")].map(node=>node.textContent);
   assert.ok(snippets.includes("npm install\nnpm run dev"));
   assert.ok(snippets.includes("npm run build\nnpm run preview"));
   for(const [name,source] of Object.entries(files)){
     if(["index.html","main.tsx","vite.config.mjs","tsconfig.json"].includes(name))assert.ok(snippets.includes(source.trimEnd()),name);
   }
   const manual=snippets.find(text=>text.startsWith("mkdir my-app"));
   for(const [name,version] of Object.entries({...app.dependencies,...app.devDependencies})){
     assert.ok(manual.includes(name+"@"+version),name);
     if(name.startsWith("@rivunex/"))assert.ok(webNames.includes(name)&&version==="1.0.0",name);
   }
 }
 if(path===join(root,"docs/packages/index.html")){
   const links=[...doc.querySelectorAll('a[href^="https://www.npmjs.com/package/"]')].map(a=>a.href);
   assert.deepEqual(links.sort(),webNames.map(name=>"https://www.npmjs.com/package/"+name+"/v/1.0.0").sort());
 }
 const report=auditDOM(doc);assert.equal(report.errors,0,JSON.stringify(report.findings));
 for(const anchor of doc.querySelectorAll("a[href]")){
  const href=anchor.getAttribute("href");
  if(href.startsWith(sourcePrefix)){
   const [ref,...parts]=href.slice(sourcePrefix.length).split("/");
   assert.match(ref,/^(?:main|[0-9a-f]{40})$/);
   if(/^[0-9a-f]{40}$/.test(revision??""))assert.equal(ref,revision,href);
   assert.ok(parts.length&&parts.every(part=>/^[a-z0-9_-][a-z0-9_.-]*$/i.test(part)),href);
   sources.add(parts.join("/"));
  }
  else if(href.startsWith("#"))assert.ok(doc.getElementById(href.slice(1)),href);
  else if(href==="/"+starterPath)assert.ok(anchor.hasAttribute("download"));
  else if(href.startsWith("/")){assert.ok(!href.startsWith("//"));await readFile(join(root,href,"index.html"));}
 }
 dom.window.close();
}
assert.ok(sources.has("docs/releases/web-1.0.md"));
for(const source of sources)await readFile(new URL("../"+source,import.meta.url));
await readFile(join(root,"chat.css"));
const browserScript=await readFile(join(root,"chat.js"),"utf8");
// Inspect the whole bundle for a leaked server adapter, regardless of where its URL occurs.
for(const marker of ["api.openai.com","api.anthropic.com","generativelanguage.googleapis.com"]){
 assert.ok(!browserScript.includes(marker),"Server provider in the chat bundle");
}
await readFile(join(root,"docs.js"));await readFile(join(root,"style.css"));assert.match(await readFile(join(root,"logo.svg"),"utf8"),/<svg\b/);await readFile(join(root,"sitemap.xml"));await readFile(join(root,"robots.txt"));
console.log("Verified",pages.length,"pages, starter ZIP, npm links, internal navigation, basic SEO and preliminary accessibility checks");
