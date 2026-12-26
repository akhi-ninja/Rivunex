import assert from "node:assert/strict";
import {readFile,readdir} from "node:fs/promises";
import {extname,join} from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";

/** Test the production dashboard in the existing isolated Playwright workflow. */
export async function verifyAIDevtools(browser){
  const example=fileURLToPath(new URL("../../examples/ai-devtools/",import.meta.url));
  const vite=fileURLToPath(new URL("../../node_modules/vite/bin/vite.js",import.meta.url));
  execFileSync(process.execPath,[vite,"build","--config",join(example,"vite.config.mjs"),"--logLevel","silent"],{stdio:"inherit",timeout:60000});
  const root=join(example,"dist"),origin="https://trace.test";
  const mime={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8"};
  const files=new Map();
  for(const file of await readdir(root,{recursive:true})){
    const contentType=mime[extname(file)];if(!contentType)continue;
    files.set("/"+file.replaceAll("\\","/"),{contentType,body:await readFile(join(root,file))});
  }
  files.set("/",files.get("/index.html"));
  const page=await browser.newPage({viewport:{width:1360,height:900}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  try{
    await page.route("**/*",route=>{
      const url=new URL(route.request().url()),response=url.origin===origin&&files.get(url.pathname);
      return response?route.fulfill(response):route.abort();
    });
    await page.goto(origin);
    await page.getByRole("button",{name:"Run workflow"}).click();
    await page.getByText("Workflow complete",{exact:true}).waitFor();
    assert.equal(await page.locator("#calls").textContent(),"2");
    assert.equal(await page.locator("#tokens").textContent(),"53");
    assert.equal(await page.locator("#rows tr").count(),5);
    await page.getByRole("button",{name:"Simulate failure"}).click();
    await page.getByText("Workflow failed",{exact:true}).waitFor();
    await page.getByLabel("Status",{exact:true}).selectOption("error");
    assert.equal(await page.locator("#rows tr").count(),3);
    await page.getByLabel("Status",{exact:true}).selectOption("all");
    await page.evaluate(()=>{document.getElementById("run").click();document.getElementById("stop").click();});
    await page.getByText("Workflow cancelled",{exact:true}).waitFor();
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),true);
    await page.getByRole("button",{name:"Clear traces"}).click();
    assert.equal(await page.locator("#rows tr").count(),0);
    assert.deepEqual(errors,[]);
    console.log("AI DevTools: production traces, success/error/cancellation, filtering and mobile layout passed");
  }finally{await page.close();}
}
