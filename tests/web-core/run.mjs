import assert from "node:assert/strict";
import {readFile, readdir} from "node:fs/promises";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";

async function schedule(page){
  // Delay the client bundle to inspect the actual pre-hydration page.
  let release;
  const ready=new Promise(resolve=>{release=resolve;});
  const block=async route=>{await ready;await route.fallback();};
  await page.route("**/assets/*.js",block);
  try{
    await page.goto("https://pilot.test/schedule",{waitUntil:"commit"});
    await page.locator("article").nth(5).waitFor();
    assert.equal(await page.locator("article").count(),6);
    await page.evaluate(()=>{window.original=document.querySelector("article");});
    await page.locator("summary").first().click();
  }finally{release();}
  await page.waitForLoadState("load");
  await page.unroute("**/assets/*.js",block);
  assert.ok(await page.evaluate(()=>window.original===document.querySelector("article")));
  assert.ok(await page.locator("details").first().evaluate(node=>node.open));
  await page.getByRole("button",{name:"Save How signals update a page"}).click();
  await page.reload();
  await page.getByRole("button",{name:"Saved (1)"}).click();
  assert.equal(await page.locator("article:visible").count(),1);
  assert.equal(await page.getByRole("link",{name:/Export calendar/}).getAttribute("href"),
    "/api/schedule?format=ics&ids=signals");
  await page.getByRole("button",{name:"Save How signals update a page"}).click();
  await page.getByText(/No saved sessions yet/).waitFor();
}

async function cart(page){
  await page.goto("https://pilot.test/cart");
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
  await page.getByRole("button",{name:"Remove Tea"}).click();
  assert.equal(await total.textContent(),"$5");
  await page.getByRole("button",{name:"Review",exact:true}).click();
  await page.getByRole("heading",{name:"Review order"}).waitFor();
  assert.equal(new URL(page.url()).pathname,"/review");
  await page.goBack();
  await page.getByRole("button",{name:"Review",exact:true}).waitFor();
  assert.equal(await note.inputValue(),"Unsweetened");
  assert.equal(await total.textContent(),"$5");
  await page.evaluate(()=>window.disposeCart());
  assert.equal(await page.locator("main").innerHTML(),"");
}

export async function verifyBrowsers(dir,tools){
  const playwright=await import(pathToFileURL(resolve(tools,"node_modules/playwright/index.mjs")).href);
  const files=new Map();
  for(const path of ["schedule","cart"])files.set("/"+path,{
    contentType:"text/html",body:await readFile(join(dir,path+".html"))
  });
  for(const file of await readdir(join(dir,"assets"))){
    if(file.endsWith(".js"))files.set("/assets/"+file,{
      contentType:"text/javascript; charset=utf-8",body:await readFile(join(dir,"assets",file))
    });
  }
  for(const name of ["chromium","firefox","webkit"]){
    const browser=await playwright[name].launch({headless:true});
    try{
      const page=await browser.newPage();
      const errors=[];
      page.on("pageerror",error=>errors.push(error.message));
      await page.route("**/*",route=>{
        const url=new URL(route.request().url());
        const file=url.origin==="https://pilot.test"&&files.get(url.pathname);
        return file?route.fulfill(file):route.abort();
      });
      await schedule(page);
      await cart(page);
      assert.deepEqual(errors,[]);
      console.log(name+" passed packaged SSR, hydration, persistence, store, focus, navigation and teardown");
    }finally{await browser.close();}
  }
}
