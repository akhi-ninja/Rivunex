import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {serve} from "./serve.mjs";

async function audit(page,axe,label){
  if(!await page.evaluate(()=>Boolean(window.axe)))await page.addScriptTag({path:axe});
  const result=await page.evaluate(async()=>{
    const {passes,violations,incomplete}=await window.axe.run(document,{
      runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]}
    });
    const describe=rule=>({id:rule.id,targets:rule.nodes.map(node=>node.target)});
    return {version:window.axe.version,passes:passes.length,violations:violations.map(describe),
      manualReview:incomplete.map(describe)};
  });
  assert.ok(result.passes>0);
  assert.deepEqual(result.violations,[],label+" violations "+JSON.stringify(result.violations));
  return {label,...result};
}

async function schedule(page,scan){
  // Hold only the client module while the browser processes the real SSR response.
  let release;
  const ready=new Promise(resolve=>{release=resolve;});
  const block=async route=>{await ready;await route.continue();};
  await page.route("**/client.js",block);
  try{
    await page.goto("/schedule",{waitUntil:"commit"});
    await page.locator("article").nth(5).waitFor();
    const response=await page.request.get("/api/schedule?format=json");
    const {sessions}=await response.json();
    assert.equal(sessions.length,6);
    assert.deepEqual(await page.locator(".talk").allTextContents(),sessions.map(s=>s.title));
    await page.evaluate(()=>{window.original=document.querySelector("article");});
    await page.locator("summary").first().press("Enter");
  }finally{release();}
  await page.waitForLoadState("load");
  await page.unroute("**/client.js",block);
  assert.ok(await page.evaluate(()=>window.original===document.querySelector("article")));
  assert.ok(await page.locator("details").first().evaluate(node=>node.open));
  const save=page.getByRole("button",{name:"Save How signals update a page"});
  await save.press("Space");
  assert.equal(await save.getAttribute("aria-pressed"),"true");
  await scan("schedule with selection");
  await page.reload();
  const saved=page.locator("nav button").last();
  assert.equal(await saved.textContent(),"Saved (1)");
  await saved.press("Enter");
  assert.equal(await saved.getAttribute("aria-pressed"),"true");
  assert.equal(await page.locator("article:visible").count(),1);
  const link=page.getByRole("link",{name:/Export calendar/});
  assert.equal(await link.getAttribute("href"),"/api/schedule?format=ics&ids=signals");
  const calendar=await page.request.get(await link.getAttribute("href"));
  assert.match(calendar.headers()["content-type"],/^text\/calendar/);
  const body=await calendar.text();
  assert.match(body,/UID:signals-/);
  assert.equal(body.match(/BEGIN:VEVENT/g)?.length,1);
  assert.equal((await page.request.get("/api/schedule?format=ics&ids=signals,signals")).status(),400);
  await save.press("Space");
  await page.getByRole("status").filter({hasText:/No saved sessions yet/}).waitFor();
  assert.ok(await saved.evaluate(node=>node===document.activeElement));
  assert.equal(await link.count(),0);
  await scan("empty saved sessions");
  await page.getByRole("button",{name:"All",exact:true}).press("Enter");
  await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw new Error("Storage denied");};});
  await save.press("Space");
  await page.getByRole("status").filter({hasText:/Storage unavailable/}).waitFor();
  assert.equal(await save.getAttribute("aria-pressed"),"true");
}

// Time synchronous DOM updates inside the browser. Exclude network and driver latency.
async function filterTimings(page){
  await page.goto("/schedule");
  return page.evaluate(()=>{
    const [all,core]=document.querySelectorAll("nav button");
    const times=[];
    for(let i=0;i<35;i++){
      const start=performance.now();
      core.click();
      if(document.querySelectorAll("article:not([hidden])").length!==2)throw Error("Broken filter");
      all.click();
      if(i>=5)times.push(performance.now()-start);
    }
    times.sort((a,b)=>a-b);
    return {samples:times.length,medianMs:times[15],p95Ms:times[28]};
  });
}

async function cart(page,scan){
  await page.goto("/cart");
  const note=page.getByRole("textbox",{name:"Coffee note"});
  await note.fill("Unsweetened");
  await note.evaluate(field=>{window.original=field;field.setSelectionRange(2,5);});
  // Preserve focus while triggering a programmatic reorder.
  await page.getByRole("button",{name:"Reverse"}).evaluate(button=>button.click());
  assert.ok(await page.evaluate(()=>window.original===document.querySelector("input") &&
    document.activeElement===window.original && window.original.selectionStart===2 &&
    window.original.selectionEnd===5));
  const total=page.locator("output");
  assert.equal(await total.textContent(),"$8");
  await page.getByRole("button",{name:"Remove Tea"}).press("Enter");
  assert.equal(await total.textContent(),"$5");
  await page.getByRole("button",{name:"Review",exact:true}).press("Enter");
  await page.getByRole("heading",{name:"Review order"}).waitFor();
  assert.equal(new URL(page.url()).pathname,"/review");
  await scan("cart review");
  await page.goBack();
  await page.getByRole("button",{name:"Review",exact:true}).waitFor();
  assert.equal(await note.inputValue(),"Unsweetened");
  assert.equal(await total.textContent(),"$5");
  await page.evaluate(()=>window.disposeCart());
  assert.equal(await page.locator("main").innerHTML(),"");
}

async function upgrade(page,scan){
  const field=page.getByRole("spinbutton",{name:"Boxes"});
  const total=page.getByRole("status",{name:"Order total"});
  for(const [phase,previous,next] of [["before",1,3],["candidate",3,5],["rollback",5,2]]){
    await page.goto("/"+phase+"/");
    assert.equal(await field.inputValue(),String(previous));
    assert.equal(await total.textContent(),"$"+previous*12);
    await field.fill("0");
    assert.equal(await total.textContent(),"$"+previous*12);
    await field.fill(String(next));
    assert.equal(await total.textContent(),"$"+next*12);
    if(phase==="candidate")await scan("upgraded order form");
  }
}

export async function verifyBrowsers(dir,tools){
  const playwright=await import(pathToFileURL(resolve(tools,"node_modules/playwright/index.mjs")).href);
  const axe=resolve(tools,"node_modules/axe-core/axe.min.js");
  const {server,origin,gzipBytes}=await serve(dir);
  const results=[];
  try{
    assert.ok(gzipBytes>0&&gzipBytes<=18*1024,"Combined Summit and cart JS gzip bytes: "+gzipBytes);
    for(const name of ["chromium","firefox","webkit"]){
      const browser=await playwright[name].launch({headless:true});
      try{
        const page=await browser.newPage({baseURL:origin});
        const errors=[],scans=[];
        page.on("pageerror",error=>errors.push(error.message));
        const scan=async label=>{
          scans.push(await audit(page,axe,label+" (1280px)"));
          await page.setViewportSize({width:320,height:680});
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),label+" overflows at 320px");
          scans.push(await audit(page,axe,label+" (320px)"));
          await page.setViewportSize({width:1280,height:800});
        };
        await schedule(page,scan);
        const filter=await filterTimings(page);
        await cart(page,scan);
        await upgrade(page,scan);
        assert.deepEqual(errors,[]);
        results.push({name,version:browser.version(),filter,scans});
        console.log(name+" passed HTTP SSR, hydration, calendar, storage, keyboard, reflow, cart, upgrade and rollback");
      }finally{await browser.close();}
    }
    return {gzipBytes,results};
  }finally{server.close();server.closeAllConnections();}
}
