import assert from "node:assert/strict";
import {readFile,readdir} from "node:fs/promises";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {audit} from "./accessibility.mjs";
import {createMigrationDemoHandler} from "../../tools/migrate/src/hosted.mjs";

const root=resolve(process.argv[2]);
const tools=resolve(process.env.RIVUNEX_BROWSER_TOOLS,"node_modules");
const {chromium}=await import(pathToFileURL(join(tools,"playwright/index.mjs")).href);
const deployment=JSON.parse(await readFile(new URL("../../vercel.json",import.meta.url),"utf8"));
const uxHeaders=Object.fromEntries(deployment.headers.find(rule=>rule.source==="/docs/ux/").headers.map(header=>[header.key,header.value]));
const migrateHeaders=Object.fromEntries(deployment.headers.find(rule=>rule.source==="/migrate/").headers.map(header=>[header.key,header.value]));
const files=new Map();
const pages=[];
for(const file of await readdir(root,{recursive:true})){
  if(file.startsWith("migration-project/")&&/\.(html|js|css|json|zip)$/.test(file)){
    const route="/"+(file.endsWith("index.html")?file.slice(0,-"index.html".length):file);
    const contentType=file.endsWith(".html")?"text/html; charset=utf-8":file.endsWith(".js")?"text/javascript":file.endsWith(".css")?"text/css":file.endsWith(".json")?"application/json":"application/zip";
    files.set(route,{contentType,body:await readFile(join(root,file))});
    continue;
  }
  if(!file.endsWith("index.html"))continue;
  const route="/"+file.replaceAll("\\","/").slice(0,-"index.html".length);
  pages.push(route);
  files.set(route,{contentType:"text/html; charset=utf-8",body:await readFile(join(root,file))});
}
assert.ok(pages.includes("/")&&pages.includes("/docs/releases/"));
for(const file of ["style.css","build-with-ai.css","chat.css","ux.css","migrate.css","logo.svg","myc-platinum.svg","rivunex-mascot.webp"]){
  files.set("/"+file,{contentType:file.endsWith(".css")?"text/css":file.endsWith(".webp")?"image/webp":"image/svg+xml",body:await readFile(join(root,file))});
}
for(const [file,contentType] of [["myc.jpg","image/jpeg"],["kennelkart.svg","image/svg+xml"],["heyoven.svg","image/svg+xml"],["chipped-monkey.png","image/png"]]){
  files.set("/brands/"+file,{contentType,body:await readFile(join(root,"brands",file))});
}
files.set("/__test__/axe.js",{contentType:"text/javascript",body:await readFile(join(tools,"axe-core/axe.min.js"))});
files.set("/ux.js",{contentType:"text/javascript",body:await readFile(join(root,"ux.js"))});
files.set("/chat.js",{contentType:"text/javascript",body:await readFile(join(root,"chat.js"))});
files.set("/migration-preview.js",{contentType:"text/javascript",body:await readFile(join(root,"migration-preview.js"))});
files.set("/migrate-project.js",{contentType:"text/javascript",body:await readFile(join(root,"migrate-project.js"))});
files.set("/migrate-demo.js",{contentType:"text/javascript",body:await readFile(join(root,"migrate-demo.js"))});
files.set("/build-with-ai.js",{contentType:"text/javascript",body:await readFile(join(root,"build-with-ai.js"))});
files.set("/docs.js",{contentType:"text/javascript",body:await readFile(join(root,"docs.js"))});
const browser=await chromium.launch({headless:true});
try{
  const serve=route=>{
    const url=new URL(route.request().url());
    const file=url.origin==="https://docs.test"&&files.get(url.pathname);
    return file?route.fulfill(url.pathname==="/docs/ux/"?{...file,headers:uxHeaders}:url.pathname==="/migrate/"?{...file,headers:migrateHeaders}:file):route.abort();
  };
  // A collapsed native menu must still be reachable after rotating or resizing.
  const noScript=await browser.newPage({baseURL:"https://docs.test",javaScriptEnabled:false,viewport:{width:320,height:740}});
  await noScript.route("**/*",serve);
  await noScript.goto("/docs/getting-started/");
  await noScript.locator("summary").click();
  await noScript.setViewportSize({width:1280,height:740});
  await noScript.locator("summary").click();
  await noScript.getByRole("navigation",{name:"Documentation"}).waitFor({state:"visible"});
  await noScript.goto("/build-with-ai/");
  assert.ok(await noScript.getByRole("link",{name:"Download AI starter"}).isVisible());
  assert.ok(await noScript.locator("#ai-fallback").isVisible());
  assert.match(await noScript.locator("#ai-memory").innerText(),/memory -- add decision/);
  await noScript.close();

  const page=await browser.newPage({baseURL:"https://docs.test"});
  await page.route("**/*",serve);
  await page.goto("/");
  const showcase=page.getByRole("region",{name:"Who uses Rivunex?"});
  assert.equal(await showcase.getByRole("link").count(),4);
  for(const brand of ["MYC.dev","KennelKart","HeyOven","Chipped Monkey"]){
    assert.ok(await showcase.getByRole("link",{name:new RegExp(brand.replace(".","\\."),"i")}).isVisible());
  }
  for(const width of [320,1280]){
    await page.setViewportSize({width,height:740});
    for(const logo of await showcase.locator("img").all()){
      await logo.scrollIntoViewIfNeeded();
      await logo.evaluate(img=>img.decode());
      assert.ok(await logo.evaluate(img=>img.complete&&img.naturalWidth>0),"Showcase logo did not load");
    }
    assert.ok(await showcase.evaluate(node=>node.scrollWidth<=node.clientWidth+1),"Showcase overflows at "+width+"px");
  }
  await page.goto("/build-with-ai/");
  const prompt=page.locator("#ai-prompt");
  for(const [assistant,guide] of Object.entries({codex:"AGENTS.md",claude:"CLAUDE.md",chatgpt:"attached Rivunex guide",cursor:"rivunex.mdc",copilot:"copilot-instructions.md"})){
    await page.locator("#ai-assistant").selectOption(assistant);
    for(const project of ["empty","existing","starter"]){
      await page.locator("#ai-project").selectOption(project);
      if(project==="empty"){
        const text=await prompt.inputValue();
        for(const name of ["main.tsx","package.json","tsconfig.json","vite.config.mjs","index.html"]){
          assert.ok(text.includes((await readFile(new URL("../../examples/web-quickstart/"+name,import.meta.url),"utf8")).trimEnd()),name);
        }
      }else assert.ok((await prompt.inputValue()).includes(guide),assistant);
      assert.equal((await prompt.inputValue()).includes("npm run verify"),project==="starter");
    }
  }
  const brief=page.locator("#ai-task");
  await brief.fill("   ");
  assert.ok(await page.locator("#ai-copy").isDisabled());
  await page.getByRole("button",{name:"Pet lookup"}).click();
  assert.match(await prompt.inputValue(),/fictional pets/);
  await brief.fill("Build a keyboard-friendly form with a <label>.");
  assert.ok((await prompt.inputValue()).includes(await brief.inputValue()));
  await page.context().grantPermissions(["clipboard-read","clipboard-write"],{origin:"https://docs.test"});
  await page.locator("#ai-copy").click();
  await page.getByText("Prompt copied.",{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),await prompt.inputValue());
  const startup=page.locator("#ai-memory-prompt");
  for(const [tool,guide] of Object.entries({codex:"AGENTS.md",claude:"CLAUDE.md",chatgpt:"source I shared",cursor:"rivunex.mdc",copilot:"copilot-instructions.md"})){
    await page.locator("#ai-memory-tool").selectOption(tool);
    const text=await startup.inputValue();
    assert.ok(text.includes(guide),tool);
    assert.equal(text.includes(".rivunex/memory.md"),tool!=="chatgpt");
    assert.match(text,/duplicate bookings/);
    if(tool==="chatgpt")assert.match(await page.locator("#ai-memory-help").innerText(),/handoff chatgpt/);
  }
  await page.locator("#ai-memory-copy").click();
  await page.getByText("Startup prompt copied.",{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),await startup.inputValue());
  await page.goto("/docs/ai/");
  const chat=page.getByRole("region",{name:"Rivunex chat"});
  const message=chat.getByRole("textbox");
  const send=chat.getByRole("button",{name:"Send"});
  const clear=chat.getByRole("button",{name:"Clear"});
  await chat.getByText("Try streaming").click();
  await chat.getByRole("button",{name:"Stop"}).click();
  await chat.getByText("Stopped",{exact:true}).waitFor();
  await clear.click();
  await chat.getByText("Explain signals").click();
  await chat.getByText("Reply complete").waitFor();
  await message.fill("Show me an example");
  await send.click();
  await chat.getByText("Reply complete").waitFor();
  assert.match(await chat.innerText(),/count\.update/);
  await message.fill("<img src=x>");
  await message.press("Enter");
  await chat.getByText("<img src=x>",{exact:true}).waitFor();
  assert.equal(await chat.locator("img").count(),0);
  await clear.click();
  assert.equal(await chat.getByRole("listitem").count(),0);
  const tooLong="x".repeat(32_001);
  await message.fill(tooLong);
  await send.click();
  await chat.getByText("Message too long. Shorten it and send again.").waitFor();
  assert.equal(await message.inputValue(),tooLong);
  assert.equal(await chat.getByRole("listitem").count(),0);
  await clear.click();
  await chat.getByText("Ready",{exact:true}).waitFor();
  await page.goto("/docs/ux/");
  const studio=page.locator("#rivunex-ux");
  const frame=studio.frameLocator('iframe[title="Sandboxed generated UX preview"]');
  await frame.getByRole("heading",{name:"Project management",exact:true}).waitFor();
  await frame.getByText("Active projects",{exact:true}).waitFor();
  await studio.getByRole("button",{name:"Project dashboard",exact:true}).waitFor();
  assert.equal(await studio.locator("iframe").getAttribute("sandbox"),"");
  assert.equal(await studio.locator("select").inputValue(),"demo");
  await studio.getByRole("button",{name:"Product landing page",exact:true}).click();
  await studio.getByRole("button",{name:"Generate UX"}).click();
  await frame.getByRole("heading",{name:"Build better experiences",exact:true}).waitFor();
  await studio.getByRole("button",{name:"Customer intake"}).click();
  await studio.getByRole("button",{name:"Generate UX"}).click();
  await frame.getByRole("heading",{name:"Customer intake",exact:true}).waitFor();
  assert.ok(await frame.getByRole("button",{name:"Submit request"}).isDisabled());
  await studio.getByRole("button",{name:"Mobile",exact:true}).click();
  assert.equal(await studio.getByRole("button",{name:"Mobile",exact:true}).getAttribute("aria-pressed"),"true");
  await studio.getByRole("checkbox").check();
  await studio.getByLabel("Design brief").fill("dark compact");
  await studio.getByRole("button",{name:"Generate UX"}).click();
  await frame.getByRole("heading",{name:"Customer intake",exact:true}).waitFor();
  // Playwright text matching deliberately excludes style/head elements. Wait inside
  // the sandboxed frame for the actual revised visual properties, across navigation.
  const previewHandle=await studio.locator('iframe[title="Sandboxed generated UX preview"]').elementHandle();
  const previewFrame=await previewHandle.contentFrame();
  assert.ok(previewFrame,"UX preview frame must exist");
  await previewFrame.waitForFunction(()=>{
    const main=document.querySelector("main.rvux");
    if(!main)return false;
    const style=getComputedStyle(main);
    return style.backgroundColor==="rgb(16, 21, 36)"&&style.gap==="14px";
  });
  assert.deepEqual(await frame.locator("main.rvux").evaluate(node=>{
    const style=getComputedStyle(node);
    return {background:style.backgroundColor,gap:style.gap};
  }),{background:"rgb(16, 21, 36)",gap:"14px"});
  const downloadPromise=page.waitForEvent("download");
  await studio.getByRole("button",{name:"Download TSX"}).click();
  assert.equal((await downloadPromise).suggestedFilename(),"Experience.tsx");
  // Exercise the live UI with a synthetic one-request credential and intercepted provider response.
  const sampleDocument=JSON.parse(await studio.locator("pre").last().textContent());
  const fixtureKey="fixture-demo-key-1234567890";
  let liveCalls=0;
  await page.route("**/api/ux-generate/",async route=>{
    liveCalls++;
    assert.equal((await route.request().allHeaders()).authorization,"Bearer "+fixtureKey);
    const body=route.request().postDataJSON();
    assert.equal(body.provider,"openai");assert.equal(body.model,"fixture-model");
    assert.ok(body.previous);assert.ok(!JSON.stringify(body).includes(fixtureKey));
    await route.fulfill({json:{document:{...sampleDocument,title:"Live provider fixture"}}});
  });
  await studio.getByRole("combobox",{name:"Model",exact:true}).selectOption("openai");
  await studio.getByLabel("Model ID",{exact:true}).fill("fixture-model");
  const credential=studio.getByLabel("Temporary provider API key",{exact:true});
  await credential.fill(fixtureKey);
  await studio.getByRole("button",{name:"Generate UX"}).click();
  await frame.getByRole("heading",{name:"Live provider fixture",exact:true}).waitFor();
  assert.equal(await credential.inputValue(),"");
  assert.equal(liveCalls,1);
  assert.ok(!(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]))).includes(fixtureKey));
  await page.addScriptTag({url:"/__test__/axe.js"});
  for(const width of [320,1280]){
    await page.setViewportSize({width,height:740});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),"Live UX Studio has horizontal overflow");
    await audit(page,join(tools,"axe-core/axe.min.js"),"UX live controls at "+width+"px");
  }
  await page.goto("/migrate/");
  const migrateHandler=createMigrationDemoHandler({env:{}});
  await page.route("**/api/migrate-demo/",async route=>{
    const response=await migrateHandler(new Request("https://www.rivunex.org/api/migrate-demo/",{
      method:"POST",headers:{origin:"https://www.rivunex.org","content-type":"application/json"},body:route.request().postData()
    }));
    await route.fulfill({status:response.status,json:await response.json()});
  });
  const project=page.getByRole("region",{name:"Migrate a complete React project"});
  const sourceTree=project.locator("#project-source-files"),targetTree=project.locator("#project-target-files");
  await sourceTree.getByRole("button",{name:"package.json",exact:true}).click();
  assert.match(await project.locator("#project-source-code").textContent(),/"react":/);
  await project.getByRole("button",{name:"Migrate React project"}).click();
  await project.getByText("Project migrated. Compare all generated files and run both applications.").waitFor();
  assert.equal(await project.locator('[data-project-stage][data-status="passed"]').count(),6);
  assert.equal(await targetTree.getByRole("button").count(),10);
  assert.match(await project.locator("#project-source-code").textContent(),/useState/);
  assert.match(await project.locator("#project-target-code").textContent(),/signal\(/);
  await sourceTree.getByRole("button",{name:"src/main.tsx",exact:true}).click();
  assert.match(await project.locator("#project-source-code").textContent(),/createRoot/);
  assert.match(await project.locator("#project-target-code").textContent(),/mount\(/);
  await targetTree.getByRole("button",{name:/src\/App\.css/}).click();
  assert.equal(await project.locator("#project-source-code").textContent(),await project.locator("#project-target-code").textContent());
  await targetTree.getByRole("button",{name:/package\.json/}).click();
  assert.match(await project.locator("#project-target-code").textContent(),/"@rivunex\/core"/);
  assert.doesNotMatch(await project.locator("#project-target-code").textContent(),/"react":/);
  for(const id of ["project-source-frame","project-target-frame"]){
    await project.locator("#"+id).scrollIntoViewIfNeeded();
    const app=page.frameLocator("#"+id);
    await app.getByRole("heading",{name:"Sprint review"}).waitFor();
    const resolveReview=app.getByRole("button",{name:"Resolve a review"});
    const approve=app.getByRole("button",{name:"Approve release"});
    assert.ok(await approve.isDisabled());
    for(let i=0;i<8;i++)await resolveReview.click();
    assert.ok(await resolveReview.isDisabled());
    await approve.click();
    assert.equal((await app.getByRole("status").innerText()).trim(),"Approved");
    assert.ok(await approve.isDisabled());
  }
  const projectDownload=page.waitForEvent("download");
  await project.getByRole("link",{name:"Download Rivunex project ZIP"}).click();
  assert.equal((await projectDownload).suggestedFilename(),"rivunex-migrated.zip");
  const migrate=page.getByRole("region",{name:"Component migration examples"});
  const runMigration=migrate.getByRole("button",{name:"Run migration"});
  for(const framework of ["React","Vue","Angular"]){
    await migrate.getByLabel("Source framework").selectOption(framework);
    await migrate.getByLabel("Example",{exact:true}).selectOption("project");
    await runMigration.click();
    await migrate.getByText("Migration complete. Try the same actions in both panels.").waitFor();
    assert.equal(await migrate.locator('[data-status="passed"]').count(),6);
    for(const id of ["migration-before","migration-after"]){
      const app=migrate.locator("#"+id);
      await app.getByRole("button",{name:"Approve project"}).click();
      assert.ok(await app.getByRole("button",{name:"Approve project"}).isDisabled());
      await app.getByRole("button",{name:"Resolve one review"}).click();
      assert.ok(await app.getByText("Pending reviews: 7").isVisible());
      assert.ok(await app.getByText("Reviewed",{exact:true}).isVisible());
    }
    await migrate.getByText("View original and converted code").click();
    for(const name of [framework+" source","Rivunex output"]){
      assert.equal(await migrate.getByRole("region",{name,exact:true}).getAttribute("tabindex"),"0");
    }
    assert.match(await migrate.locator("#migration-output").textContent(),/signal\(/);
    await migrate.getByText("View original and converted code").click();
  }
  const candidateDownload=page.waitForEvent("download");
  await migrate.getByRole("button",{name:"Download App.tsx"}).click();
  assert.equal((await candidateDownload).suggestedFilename(),"App.tsx");
  for(const framework of ["React","Vue","Angular"]){
    await migrate.getByLabel("Source framework").selectOption(framework);
    await migrate.getByLabel("Example",{exact:true}).selectOption("unsupported");
    await runMigration.click();
    await migrate.getByText("Review required. No candidate generated.").waitFor();
    assert.ok(await migrate.getByRole("button",{name:"Download App.tsx"}).isDisabled());
    assert.ok(await migrate.getByRole("button",{name:"Download report JSON"}).isEnabled());
  }
  // The migration page enforces script-src self; load the test-only axe script from that origin.
  await page.addScriptTag({url:"/__test__/axe.js"});
  for(const width of [320,1280]){
    await page.setViewportSize({width,height:740});
    assert.ok(await page.evaluate(()=>[document.documentElement,...document.querySelectorAll("pre")].every(node=>node.scrollWidth<=node.clientWidth+1)),"Migration demo overflow at "+width);
    await audit(page,join(tools,"axe-core/axe.min.js"),"Migration demo at "+width+"px");
  }
  await page.goto("/docs/getting-started/");
  await page.context().grantPermissions(["clipboard-read","clipboard-write"],{origin:"https://docs.test"});
  await page.getByRole("button",{name:"Copy main.tsx"}).click();
  await page.getByText("Copied",{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),(await readFile(new URL("../../examples/web-quickstart/main.tsx",import.meta.url),"utf8")).trimEnd());
  await page.setViewportSize({width:320,height:740});
  const menu=page.getByRole("navigation",{name:"Documentation"});
  await menu.waitFor({state:"hidden"});
  await page.locator("summary").click();
  await menu.waitFor({state:"visible"});
  await page.setViewportSize({width:1280,height:740});
  for(const path of pages){
    await page.goto(path);
    if(path==="/docs/ux/"||path==="/migrate/")await page.addScriptTag({url:"/__test__/axe.js"});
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

