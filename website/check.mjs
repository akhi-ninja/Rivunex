import assert from "node:assert/strict";
import {readFile,readdir} from "node:fs/promises";
import {resolve,join,relative,sep} from "node:path";
import {projectDigest,migrateProjectDemo} from "../tools/migrate/src/project-demo.mjs";
import {files,starterPath} from "./quickstart.mjs";
import {webNames} from "../scripts/web-core.mjs";
import {unzipSync,strFromU8} from "fflate";
import {JSDOM} from "jsdom";
import {auditDOM} from "@rivunex/a11y";
const root=resolve(process.argv[2]??"website/dist");
async function walk(dir){const all=[];for(const entry of await readdir(dir,{withFileTypes:true})){const path=join(dir,entry.name);if(entry.isDirectory())all.push(...await walk(path));else if(entry.name.endsWith(".html"))all.push(path);}return all;}
assert.match(await readFile(join(root,"myc-platinum.svg"),"utf8"),/MYC\.dev/);
const mascot=await readFile(join(root,"rivunex-mascot.webp"));
assert.equal(mascot.subarray(0,4).toString(),"RIFF");
assert.equal(mascot.subarray(8,12).toString(),"WEBP");
assert.ok(mascot.length<250_000,"Keep the initial homepage image lightweight");
assert.deepEqual(mascot,await readFile(new URL("rivunex-mascot.webp",import.meta.url)));
// Verify the actual JPEG header and frame dimensions, not just its filename.
const card=await readFile(join(root,"rivunex-social-v1.jpg"));
assert.deepEqual(card.subarray(0,3),Buffer.from([0xff,0xd8,0xff]));
assert.ok(card.length<300_000,"Keep crawler downloads lightweight");
assert.deepEqual(card,await readFile(new URL("rivunex-social-v1.jpg",import.meta.url)));
function jpegDimensions(bytes){
 for(let i=2;i+4<bytes.length;){
  assert.equal(bytes[i++],0xff,"Expected a JPEG marker");
  while(bytes[i]===0xff)i++;
  const marker=bytes[i++];
  if(marker===0xd9||marker===0xda)break;
  const length=bytes.readUInt16BE(i);
  assert.ok(length>=2&&i+length<=bytes.length,"Invalid JPEG segment");
  if(marker===0xc0||marker===0xc2)return [bytes.readUInt16BE(i+5),bytes.readUInt16BE(i+3)];
  i+=length;
 }
 throw Error("JPEG has no supported frame");
}
assert.deepEqual(jpegDimensions(card),[1200,630]);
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
const pages=(await walk(root)).filter(path=>!relative(root,path).startsWith("migration-project"+sep));
const projectManifest=JSON.parse(await readFile(join(root,"migration-project/manifest.json"),"utf8"));
const projectDemo=await migrateProjectDemo();
assert.equal(projectManifest.previewDigest,projectDemo.previewDigest);
assert.equal(projectDigest(projectManifest.sourceFiles),projectDigest(projectDemo.sourceFiles));
for(const [manifestPath,prefix,expected] of [[projectManifest.sourceZip,"sprint-review-react/",projectDemo.sourceFiles],[projectManifest.targetZip,"rivunex-migrated/",projectDemo.outputFiles]]){
 const zip=unzipSync(await readFile(join(root,manifestPath)));
 assert.deepEqual(Object.keys(zip).sort(),Object.keys(expected).map(x=>prefix+x).sort());
 for(const [name,content] of Object.entries(expected))assert.equal(strFromU8(zip[prefix+name]),content,name);
}
for(const preview of [projectManifest.sourcePreview,projectManifest.targetPreview]){
 const html=new JSDOM(await readFile(join(root,preview,"index.html"),"utf8")).window.document;
 assert.equal(html.querySelector('meta[name="robots"]').content,"noindex, nofollow");
 assert.ok(html.querySelector('script[type="module"][src]'));
 for(const asset of html.querySelectorAll('script[src],link[rel="stylesheet"]'))await readFile(join(root,preview,asset.getAttribute("src")??asset.getAttribute("href")));
}
assert.equal(pages.length,21);
const aiFiles=["/rivunex-ai-starter.zip","/rivunex-ai-tools.zip","/llms.txt","/rivunex-context.md"];
const starterAI=unzipSync(await readFile(join(root,"rivunex-ai-starter.zip")));
const toolsAI=unzipSync(await readFile(join(root,"rivunex-ai-tools.zip")));
for(const file of ["cli.mjs","check.mjs","mcp.mjs","memory.mjs","snapshot.mjs","reference.mjs","project.mjs","LICENSE"])
 assert.ok(toolsAI["rivunex-ai-tools/"+file],file);
for(const file of ["AGENTS.md","CLAUDE.md",".agents/skills/rivunex/SKILL.md",".claude/skills/rivunex/SKILL.md",".github/copilot-instructions.md",".cursor/rules/rivunex.mdc","tools/check.mjs","tools/mcp.mjs","tools/memory.mjs","LICENSE"])
 assert.ok(starterAI["rivunex-ai-starter/"+file],file);
assert.equal(JSON.parse(strFromU8(starterAI["rivunex-ai-starter/package.json"])).scripts.memory,"node tools/memory.mjs");
for(const archive of [starterAI,toolsAI])assert.ok(!Object.keys(archive).some(path=>path.includes("/.rivunex/")));
assert.equal(strFromU8(starterAI["rivunex-ai-starter/main.tsx"]),files["main.tsx"]);
assert.equal(strFromU8(starterAI["rivunex-ai-starter/rivunex-context.md"]),await readFile(join(root,"rivunex-context.md"),"utf8"));
assert.match(await readFile(join(root,"llms.txt"),"utf8"),/rivunex-context\.md/);
const canonicalPages=new Set();
const titles=new Set();
const descriptions=new Set();
const siteOrigin=new URL(process.env.RIVUNEX_DOCS_ORIGIN??
  (process.env.VERCEL_ENV==="production"?"https://www.rivunex.org":"https://rivunex.invalid")).origin;
const hidden=process.env.VERCEL_ENV==="preview"||siteOrigin==="https://rivunex.invalid";
function checkSearch(doc,path){
 const route="/"+relative(root,path).split(sep).join("/").slice(0,-"index.html".length);
 const canonical=siteOrigin+route;
 const meta=name=>doc.querySelector('meta[name="'+name+'"]')?.content;
 const og=property=>doc.querySelector('meta[property="'+property+'"]')?.content;
 const shareURL=siteOrigin+"/rivunex-social-v1.jpg";
 const shareAlt=og("og:image:alt");
 assert.equal(doc.querySelectorAll('meta[property="og:image"]').length,1,path);
 assert.equal(doc.querySelectorAll('meta[name="twitter:image"]').length,1,path);
 assert.equal(og("og:image"),shareURL,path);
 assert.equal(og("og:image:secure_url"),shareURL.startsWith("https:")?shareURL:undefined,path);
 assert.equal(og("og:image:type"),"image/jpeg",path);
 assert.equal(og("og:image:width"),"1200",path);
 assert.equal(og("og:image:height"),"630",path);
 assert.match(shareAlt,/Rivunex.*mascot/,path);
 assert.equal(og("og:locale"),"en_US",path);
 assert.equal(og("og:site_name"),"Rivunex",path);
 assert.equal(og("og:title"),doc.title,path);
 assert.equal(og("og:description"),meta("description"),path);
 assert.equal(meta("twitter:title"),doc.title,path);
 assert.equal(meta("twitter:description"),meta("description"),path);
 assert.equal(meta("twitter:card"),"summary_large_image",path);
 assert.equal(meta("twitter:image"),shareURL,path);
 assert.equal(meta("twitter:image:alt"),shareAlt,path);
 assert.equal(doc.querySelectorAll('link[rel="canonical"]').length,1,path);
 assert.equal(doc.querySelector('link[rel="canonical"]').href,canonical,path);
 assert.equal(doc.querySelector('meta[property="og:url"]')?.content,canonical,path);
 assert.equal(meta("robots"),hidden?"noindex, nofollow":"index, follow, max-image-preview:large",path);
 const verify=route==="/"&&!hidden&&process.env.VERCEL_ENV==="production";
 assert.equal(meta("google-site-verification"),verify?process.env.GOOGLE_SITE_VERIFICATION||undefined:undefined,path);
 assert.ok(doc.title&&!titles.has(doc.title),path);
 assert.ok(meta("description")&&!descriptions.has(meta("description")),path);
 titles.add(doc.title);
 descriptions.add(meta("description"));
 if(!hidden)canonicalPages.add(canonical);
 const data=JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent);
 assert.equal(data["@context"],"https://schema.org");
 const find=type=>data["@graph"].find(entry=>entry["@type"]===type);
 assert.equal(find("WebSite").url,siteOrigin+"/");
 const image=find("ImageObject");
 assert.equal(image.contentUrl,shareURL);
 assert.deepEqual([image.width,image.height],[1200,630]);
 assert.equal(image.caption,shareAlt);
 assert.equal(find(route==="/about/"?"ProfilePage":"WebPage").url,canonical);
 assert.equal(doc.querySelector('footer a[href="/about/"]')?.textContent,"Akhil Gopinath",path);
 if(route==="/"||route==="/about/"){
   assert.equal(meta("author"),"Akhil Gopinath");
   assert.match(doc.querySelector("main").textContent,/Akhil Gopinath/);
   assert.match(meta("description"),/Akhil Gopinath/);
   const person=route==="/"?find("Person"):find("ProfilePage").mainEntity;
   assert.equal(person["@type"],"Person");
   assert.equal(person.name,"Akhil Gopinath");
   assert.equal(person["@id"],siteOrigin+"/about/#akhil-gopinath");
   assert.deepEqual(person.sameAs,[
     "https://github.com/akhi-ninja",
     "https://www.linkedin.com/in/akhil-gopinath-b915bb17/"
   ],path);
   if(route==="/"){
     const project=find("SoftwareSourceCode");
     assert.equal(project.creator["@id"],person["@id"]);
     assert.equal(project.image["@id"],image["@id"]);
     assert.equal(find("WebPage").primaryImageOfPage["@id"],image["@id"]);
     assert.match(doc.title,/AI-ready TypeScript/);
     assert.ok(meta("description").length<=160);
     assert.equal(project.codeRepository,"https://github.com/akhi-ninja/Rivunex");
     assert.equal(doc.querySelector('main a[href="/about/"]').textContent,person.name);
   }else{
     for(const url of person.sameAs)assert.ok(doc.querySelector('main a[rel="me"][href="'+url+'"]'),url);
   }
 }else{
   assert.equal(find("BreadcrumbList").itemListElement.at(-1).item,canonical);
 }
}
for(const path of pages){
 const dom=new JSDOM(await readFile(path,"utf8"));const doc=dom.window.document;
 assert.equal(doc.querySelectorAll("h1").length,1,path);
 checkSearch(doc,path);
 assert.equal(doc.querySelector('link[rel="stylesheet"]').getAttribute("href"),"/style.css");
 assert.ok(doc.querySelector('a[href="https://github.com/sponsors/akhi-ninja"]'));
 assert.ok(doc.querySelector('a[href="https://myc.dev/"]'));
 assert.doesNotMatch(doc.body.textContent,/publication (?:is )?pending|alpha publication is in progress/i);
 assert.ok(doc.querySelector('script[src="/docs.js"][defer]'));
 const isUX=path===join(root,"docs/ux/index.html");
 assert.equal(Boolean(doc.querySelector('script[src="/ux.js"][type="module"]')),isUX);
 assert.equal(Boolean(doc.querySelector('link[href="/ux.css"]')),isUX);
 assert.equal(Boolean(doc.querySelector('#rivunex-ux[data-mode="embedded"]')),isUX);
 if(isUX){
   assert.match(doc.querySelector("main").textContent,/experimental SDK available on npm/);
   assert.doesNotMatch(doc.querySelector("main").textContent,/not yet on npm|After npm publication/);
   assert.ok(doc.querySelector('a[href="https://www.npmjs.com/package/@rivunex/ux/v/0.1.0"]'));
   assert.match(doc.querySelector("main").textContent,/does not store the key/);
   assert.match(doc.querySelector("main").textContent,/npm install @rivunex\/ux@0.1.0/);
 }
 const isAI=path===join(root,"docs/ai/index.html");
 assert.equal(Boolean(doc.querySelector('script[src="/chat.js"][type="module"]')),isAI);
 assert.equal(Boolean(doc.querySelector('link[href="/chat.css"]')),isAI);
 assert.equal(Boolean(doc.querySelector('#rivunex-chat[data-mode="embedded"]')),isAI);
 if(isAI){
   const snippets=[...doc.querySelectorAll("pre code")].map(node=>node.textContent);
   assert.ok(!snippets.includes("npm install @rivunex/ai@1.1.0"));
   assert.ok(snippets.includes("npm install @rivunex/ai@1.2.0"));
   assert.doesNotMatch(doc.querySelector("main").textContent,/1\.2\.0 candidate|After verified publication/);
   assert.ok(doc.querySelector('a[href="https://www.npmjs.com/package/@rivunex/ai/v/1.2.0"]'));
 }
 const isBuildAI=path===join(root,"build-with-ai/index.html");
 assert.ok(doc.querySelector('header a[href="/build-with-ai/"]'));
 assert.equal(Boolean(doc.querySelector('script[src="/build-with-ai.js"][defer]')),isBuildAI);
 assert.equal(Boolean(doc.querySelector('link[href="/build-with-ai.css"]')),isBuildAI);
 if(isBuildAI){
   assert.ok(doc.querySelector('header a[href="/build-with-ai/"][aria-current="page"]'));
   for(const href of aiFiles)assert.ok(doc.querySelector('a[download][href="'+href+'"]'),href);
   assert.equal(doc.querySelectorAll("#ai-assistant option").length,5);
   assert.equal(doc.querySelectorAll("#ai-memory-tool option").length,5);
   const example=doc.querySelector("#ai-memory .ai-notes pre").textContent;
   for(const kind of ["decision","next"])assert.ok(example.split("\n").some(line=>
     line.includes("add "+kind+" ") && line.includes("workshop")),"Filtered handoff missing the "+kind+" note");
 }
 const isMigration=path===join(root,"migrate/index.html");
 assert.ok(doc.querySelector('header a[href="/migrate/"]'));
 assert.equal(Boolean(doc.querySelector('script[src="/migrate-demo.js"]')),isMigration);
 assert.equal(Boolean(doc.querySelector('script[src="/migrate-project.js"]')),isMigration);
 assert.equal(Boolean(doc.querySelector('script[src="/migration-preview.js"]')),isMigration);
 assert.equal(Boolean(doc.querySelector('link[href="/migrate.css"]')),isMigration);
 if(isMigration){
   assert.equal(doc.querySelector('header a[href="/migrate/"]').getAttribute("aria-current"),"page");
   assert.deepEqual([...doc.querySelectorAll("#migration-agents [data-stage]")].map(x=>x.getAttribute("data-stage")),["Discovery","Migration","Integration","UX","Testing","Repair"]);
   assert.equal(doc.querySelectorAll("#migration-sample option").length,3);
   assert.deepEqual([...doc.querySelectorAll("#migration-framework option")].map(x=>x.value),["React","Vue","Angular"]);
   assert.ok(doc.querySelector("#migration-before")&&doc.querySelector("#migration-after"));
   assert.ok(doc.querySelector("#project-migration-demo #project-migration-run"));
   assert.equal(doc.querySelectorAll("#project-source-files button").length,7);
   assert.equal(doc.querySelector("#project-source-slot").getAttribute("data-preview-src"),projectManifest.sourcePreview);
   assert.ok(doc.querySelector("#project-target-slot[hidden]"));
   assert.ok(doc.querySelector("#project-target-download[hidden]"));
   assert.deepEqual([...doc.querySelectorAll("#project-migration-agents [data-project-stage]")].map(x=>x.getAttribute("data-project-stage")),["Discovery","Migration","Integration","UX","Testing","Repair"]);
   assert.ok(doc.querySelector("#migration-download[disabled]"));
   assert.ok(doc.querySelector("#migration-report[disabled]"));
   assert.match(doc.querySelector("main").textContent,/Not yet on npm/);
 }
 const isCompare=path===join(root,"compare/index.html");
 assert.ok(doc.querySelector('header a[href="/compare/"]'),"Comparison must be reachable from every page");
 if(isCompare){
   assert.equal(doc.querySelector('header a[href="/compare/"]').getAttribute("aria-current"),"page");
   const matrix=doc.querySelector(".compare-table");
   assert.ok(matrix.querySelector("caption").textContent.includes("Modern web frameworks"));
   assert.deepEqual([...matrix.querySelectorAll('thead th[scope="col"]')].map(node=>node.firstChild.textContent),["Capability","Rivunex","React","Vue","Angular","Svelte"]);
   assert.equal(matrix.querySelectorAll('tbody th[scope="row"]').length,10);
   assert.equal(matrix.querySelectorAll("tbody td").length,50);
   assert.equal(doc.querySelector(".compare-table-scroll").getAttribute("tabindex"),"0");
   assert.match(doc.querySelector("main").textContent,/October 12, 2021/);
   assert.match(doc.querySelector("main").textContent,/Angular is not currently included/);
   assert.match(doc.querySelector("main").textContent,/Published, experimental/);
   assert.ok(doc.querySelector('a[href="https://learn.microsoft.com/en-us/lifecycle/announcements/silverlight-end-of-support"]'));
   assert.ok(doc.querySelector('a[href="/docs/ux/"]'));
 }
 const isHome=path===join(root,"index.html");
 const mascots=doc.querySelectorAll('img[src="/rivunex-mascot.webp"]');
 assert.equal(mascots.length,isHome?1:0);
 assert.equal(doc.querySelectorAll(".showcase").length,isHome?1:0);
 if(isHome){
   assert.ok(doc.querySelector('main a[href="/build-with-ai/"]'));
   assert.ok(doc.querySelector('main a[href="/compare/"]'));
   assert.ok(doc.querySelector('main a[href="/migrate/"]'));
   assert.equal(mascots[0].getAttribute("width"),"900");
   assert.equal(mascots[0].getAttribute("height"),"900");
   assert.match(mascots[0].alt,/Rivunex.*mascot/);
   assert.equal(mascots[0].getAttribute("fetchpriority"),"high");
   assert.doesNotMatch(doc.querySelector("main").textContent,/PageSignal/);
   const showcase=doc.querySelector('section[aria-labelledby="showcase-title"]');
   assert.equal(showcase.querySelector("h2").textContent,"Who uses Rivunex?");
   const cards=[...showcase.querySelectorAll("a.showcase-card")];
   assert.deepEqual(cards.map(card=>card.href),["https://myc.dev/","https://www.kennelkart.com/","https://www.heyoven.com/","https://chippedmonkey.com/"]);
   assert.deepEqual(cards.map(card=>card.querySelector("img").getAttribute("src")),["/brands/myc.jpg","/brands/kennelkart.svg","/brands/heyoven.svg","/brands/chipped-monkey.png"]);
   for(const card of cards){
     const logo=card.querySelector("img");
     assert.ok(logo.alt||card.querySelector(".showcase-name")?.textContent,"Each logo link needs an accessible name");
     assert.ok(Number(logo.getAttribute("width"))>0&&Number(logo.getAttribute("height"))>0);
     assert.equal(logo.getAttribute("loading"),"lazy");
     const asset=logo.getAttribute("src").slice(1);
     const bytes=await readFile(join(root,asset));
     assert.ok(bytes.length>0&&bytes.length<100_000);
     assert.deepEqual(bytes,await readFile(new URL(asset,import.meta.url)));
   }
   const ai=doc.querySelector(".ai-release");
   assert.match(ai.querySelector("h2").textContent,/Rivunex AI 1\.2\.0/);
   assert.equal(ai.querySelector("pre code").textContent,"npm install @rivunex/ai@1.2.0");
   assert.equal(ai.querySelectorAll(".ai-feature").length,6);
   assert.ok(ai.querySelector('a[href="https://www.npmjs.com/package/@rivunex/ai/v/1.2.0"]'));
   assert.ok(doc.querySelector('a[href="https://www.npmjs.com/package/@rivunex/ux/v/0.1.0"]'));
 }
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
   assert.deepEqual(links.sort(),[...webNames.map(name=>"https://www.npmjs.com/package/"+name+"/v/1.0.0"),"https://www.npmjs.com/package/@rivunex/ai/v/1.2.0","https://www.npmjs.com/package/@rivunex/ux/v/0.1.0"].sort());
   assert.equal([...doc.querySelectorAll("h3")].filter(h=>h.textContent==="@rivunex/ux").length,1);
   assert.ok([...doc.querySelectorAll("pre code")].some(c=>c.textContent==="npm install @rivunex/ux@0.1.0"));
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
  else if(aiFiles.includes(href)||href==="/"+starterPath||[projectManifest.sourceZip,projectManifest.targetZip].includes(href)){assert.ok(anchor.hasAttribute("download"));await readFile(join(root,href));}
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
await readFile(join(root,"ux.css"));
const studioScript=await readFile(join(root,"ux.js"),"utf8");
for(const marker of ["api.openai.com","api.anthropic.com","generativelanguage.googleapis.com","OPENAI_API_KEY","ANTHROPIC_API_KEY","engine.server"]){
 assert.ok(!studioScript.includes(marker),"Server adapter or credential reference in the UX browser bundle");
}
await readFile(join(root,"docs.js"));await readFile(join(root,"style.css"));assert.match(await readFile(join(root,"logo.svg"),"utf8"),/<svg\b/);
const xml=new JSDOM(await readFile(join(root,"sitemap.xml"),"utf8"),{contentType:"application/xml"});
const urls=[...xml.window.document.querySelectorAll("loc")].map(loc=>loc.textContent);
assert.deepEqual(urls.sort(),[...canonicalPages].sort(),"Sitemap must match indexable canonical URLs");
xml.window.close();
const robots=await readFile(join(root,"robots.txt"),"utf8");
assert.ok(robots.includes("Sitemap: "+siteOrigin+"/sitemap.xml"));
assert.ok(robots.split("\n").includes(hidden?"Disallow: /":"Allow: /"));
if(!hidden)assert.doesNotMatch(robots,/^Disallow: \/$/m);
console.log("Verified",pages.length,"pages, starter ZIP, npm links, internal navigation, creator attribution, social card JPEG and search metadata, sitemap and preliminary accessibility checks");

