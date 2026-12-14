import assert from "node:assert/strict";
import {copyFile,mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {createServer} from "vite";
import {rivunex} from "@rivunex/vite";

export async function verifyHot(browser){
  const example=fileURLToPath(new URL("../../examples/vite-hot/",import.meta.url));
  const root=await mkdtemp(join(example,"hmr-test-"));
  let server, page;
  try{
    for(const name of ["main.ts","App.tsx","index.html"])
      await copyFile(join(example,name),join(root,name));
    const file=join(root,"App.tsx");
    const original=await readFile(file,"utf8");
    server=await createServer({
      root,configFile:false,logLevel:"silent",plugins:[rivunex({hmr:"explicit"})],
      cacheDir:join(root,".vite"),server:{host:"127.0.0.1",port:0}
    });
    await server.listen();
    page=await browser.newPage();
    const connected=page.waitForEvent("console",msg=>msg.text().includes("[vite] connected"));
    await page.goto(server.resolvedUrls.local[0]);
    await connected;
    await page.getByRole("button").click();
    const field=page.getByLabel("Draft");
    await field.fill("Rivunex");
    await field.evaluate(el=>el.setSelectionRange(1,5));
    await page.evaluate(()=>{window.beforeEdit=true;});
    await writeFile(file,original.replace("Edit this heading without losing count","Updated heading"));
    await page.getByRole("heading",{name:"Updated heading"}).waitFor();
    assert.equal(await page.evaluate(()=>window.beforeEdit),true);
    assert.match(await page.getByRole("button").textContent(),/1$/);
    assert.deepEqual(await field.evaluate(el=>[el.value,el===document.activeElement,el.selectionStart,el.selectionEnd]),
      ["Rivunex",true,1,5]);
    await page.getByRole("button").click();
    assert.match(await page.getByRole("button").textContent(),/2$/);
  }finally{
    await page?.close();
    await server?.close();
    await rm(root,{recursive:true,force:true});
  }
}
