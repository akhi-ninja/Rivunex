import {verifyHot} from "./hot.mjs";
import {verifyAIDevtools} from "./ai-devtools.mjs";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve,join,extname} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
const toolDir=process.env.RIVUNEX_BROWSER_TOOLS;
if(!toolDir)throw Error("Set RIVUNEX_BROWSER_TOOLS to the isolated Playwright installation");
const {chromium,firefox,webkit}=await import(pathToFileURL(join(resolve(toolDir),"node_modules/playwright/index.mjs")).href);
const dist=fileURLToPath(new URL("dist/",import.meta.url));
const types={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8"};
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,"http://localhost").pathname;
  if(!/^\/[A-Za-z0-9_./-]*$/.test(path)||path.split("/").includes("..")){res.writeHead(400);res.end();return;}
  const relative=path==="/"||path.startsWith("/details/")?"index.html":path.slice(1);
  const body=await readFile(join(dist,relative));
  res.writeHead(200,{"content-type":types[extname(relative)]??"application/octet-stream"});res.end(body);
 }catch{res.writeHead(404);res.end();}
});
await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
const origin="http://127.0.0.1:"+server.address().port;
try{
 for(const [name,engine] of Object.entries({chromium,firefox,webkit})){
  const browser=await engine.launch({headless:true});
  try{
   const page=await browser.newPage();const errors=[];
   page.on("pageerror",e=>errors.push(e.message));
   await page.goto(origin);await page.waitForFunction(()=>!!window.fixture);
   await page.getByRole("button",{name:"Retry report"}).click();
   await page.getByText("Report ready",{exact:true}).waitFor();
   assert.deepEqual(await page.evaluate(()=>window.fixture.asyncEvents),[
     {boundary:"async",phase:"fallback",attempt:1},
     {boundary:"async",phase:"load",attempt:1},
     {boundary:"async",phase:"fallback",attempt:2}
   ]);
   const failures=page.getByRole("list",{name:"Failure history"});
   assert.equal(await failures.getByRole("listitem").count(),4);
   assert.match(await failures.getByRole("listitem").first().textContent(),/Dashboard.Report.*fallback.*attempt 2/);
   const search=page.getByRole("searchbox",{name:"Filter by component or phase"});
   await search.fill("PANEL");
   assert.equal(await failures.getByRole("listitem").count(),1);
   assert.match(await failures.textContent(),/Dashboard.Panel.*content/);
   await page.getByRole("button",{name:"Clear history"}).click();
   await page.getByText("No failures recorded.",{exact:true}).waitFor();
   await page.locator("summary").filter({hasText:"Rivunex failures"}).press("Enter");
   assert.equal(await search.isVisible(),false);
   await page.getByRole("button",{name:"Lazy 0"}).click();
   await page.evaluate(()=>window.fixture.finishLoad());
   await page.getByRole("button",{name:"Lazy 1"}).click();
   await page.getByRole("button",{name:"Lazy 2"}).waitFor();
   const binding=page.locator("dl[aria-label='Component bindings']");
   assert.equal(await binding.locator("dt").textContent(),"Counter.count");
   assert.equal(await binding.locator("small").textContent(),"0 changes");
   await page.getByRole("button",{name:"Increment"}).click();
   assert.match(await binding.locator("dd").textContent(),/^0 → 1/);
   assert.equal(await binding.locator("small").textContent(),"1 change");
   const profile=page.locator("ul[aria-label='Profiled components'] > li");
   assert.equal(await profile.locator(":scope > strong").textContent(),"App #1");
   assert.match(await profile.locator("ul li").textContent(),/Counter #2Setup .* ms2 reads · 0 unchanged/);
   assert.equal(await page.locator("#count").textContent(),"1");
   await page.locator("summary").filter({hasText:"Performance timeline"}).click();
   const samples=page.getByRole("list",{name:"Performance samples"});
   await samples.locator("meter").first().waitFor();
   assert.equal(await samples.locator("meter").count(),4);
   const [download]=await Promise.all([
     page.waitForEvent("download"),
     page.getByRole("button",{name:"Download JSON"}).click()
   ]);
   const report=JSON.parse(await readFile(await download.path(),"utf8"));
   assert.deepEqual(report.samples.map(s=>s.phase),["setup","setup","read","read"]);
   assert.equal(report.samples.at(-1).binding,"count");
   await page.getByRole("button",{name:"Clear timeline"}).click();
   await page.getByText("Waiting for a component setup or binding read.",{exact:true}).waitFor();
   assert.equal(await samples.locator("meter").count(),0);
   await page.locator("#rows li").first().evaluate(el=>{window.originalRow=el;});
   const field=page.getByLabel("Edit Second");
   await field.fill("Rivunex");
   await field.evaluate(el=>el.setSelectionRange(1,5));
   // Programmatic click keeps focus inside the row that moves.
   await page.getByRole("button",{name:"Reverse"}).evaluate(el=>el.click());
   assert.deepEqual(await field.evaluate(el=>[el===document.activeElement,el.selectionStart,el.selectionEnd]),[true,1,5]);
   assert.deepEqual(await page.locator("#rows li").allTextContents(),["Second","First"]);
   assert.equal(await page.locator("#rows li").last().evaluate(el=>el===window.originalRow),true);
   await page.getByLabel("Email").fill("invalid");
   assert.equal(await page.getByLabel("Email").getAttribute("aria-invalid"),"true");
   await page.getByLabel("Email").fill("test@example.test");
   assert.equal(await page.getByLabel("Email").getAttribute("aria-invalid"),"false");
   const nickname=page.getByLabel("Nickname");
   await page.getByRole("button",{name:"Save profile"}).click();
   assert.equal(await nickname.getAttribute("aria-describedby"),"nickname-error");
   await nickname.fill("Riya");
   await page.getByRole("button",{name:"Retry panel"}).click();
   await page.getByText("Panel restored",{exact:true}).waitFor();
   assert.equal(await nickname.inputValue(),"Riya");
   assert.equal(await page.getByRole("button",{name:"Retry panel"}).count(),0);
   await page.getByLabel("Alerts").check();
   await nickname.press("Enter");
   await page.getByText("Riya subscribed",{exact:true}).waitFor();
   await page.getByRole("button",{name:"Reset profile"}).click();
   assert.equal(await nickname.inputValue(),"");
   assert.equal(await page.getByLabel("Alerts").isChecked(),false);
   const routeHeading = name => page.getByRole("heading", {level: 2, name, exact: true});
   await routeHeading("Home screen").waitFor();
   const draft=page.getByLabel("Layout draft");
   await draft.fill("Keep my changes");
   await page.getByRole("link",{name:"Details"}).click();
   await page.waitForURL("**/details/42");
   await routeHeading("Details 42").waitFor();
   assert.equal(await draft.inputValue(),"Keep my changes");
   await page.goBack();
   await page.waitForURL(origin + "/");
   await routeHeading("Home screen").waitFor();
   assert.equal(await draft.inputValue(),"Keep my changes");
   assert.equal(await page.evaluate(()=>window.fixture.reused()),true);
   assert.deepEqual(await page.evaluate(()=>window.fixture.rollbackInput()),
     {same:true,focused:true,value:"user draft",start:1,end:6,
       diagnostics:[{reason:"marker",path:[1],policy:"remount"}]});
   await page.locator("#hydrated-button").click();
   assert.equal(await page.locator("#hydrated-button").textContent(),"Hydrated 1");
   await page.locator("#toggle").click();assert.equal(await page.locator("#branch").count(),0);
   await page.locator("#toggle").click();assert.equal(await page.locator("#branch").textContent(),"Visible");
   assert.deepEqual(await page.evaluate(()=>window.fixture.offline()),{status:"offline",restored:1,remaining:0,seen:["one"]});
   assert.equal((await page.evaluate(()=>window.fixture.audit())).errors,0);
   await page.evaluate(()=>window.fixture.disposeHydration());
   await page.locator("#hydrated-button").click();
   assert.equal(await page.locator("#hydrated-button").textContent(),"Hydrated 1");
   assert.deepEqual(await page.evaluate(()=>window.fixture.preferences(true)),{values:[false,true],draft:"edited"});
   await page.reload();
   await page.waitForFunction(()=>!!window.fixture);
   assert.deepEqual(await page.evaluate(()=>window.fixture.preferences(false)),{values:[true],draft:""});
   assert.deepEqual(errors,[]);
   await verifyHot(browser);
   if(name==="chromium")await verifyAIDevtools(browser);
   console.log(name+": rendering, keyed identity, forms, history, hydration, IndexedDB and preliminary accessibility passed");
  }finally{await browser.close();}
 }
}finally{await new Promise(resolve=>server.close(resolve));}
