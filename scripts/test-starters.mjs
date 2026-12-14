import assert from "node:assert/strict";
import {execFileSync, spawn} from "node:child_process";
import {once} from "node:events";
import {mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import {createServer} from "node:net";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {JSDOM} from "jsdom";

async function checkBrowser(cwd) {
  const html = await readFile(join(cwd,"dist/index.html"),"utf8");
  const {window} = new JSDOM(html,{runScripts:"outside-only"});
  try {
    const script = window.document.querySelector('script[type="module"]').getAttribute("src");
    assert.match(script,/^\/assets\/[\w-]+\.js$/);
    window.eval(await readFile(join(cwd,"dist",script),"utf8"));
    const count = window.document.querySelector("p");
    assert.equal(count.textContent,"Count: 0");
    window.document.querySelector("button").click();
    await delay(0);
    assert.equal(count.textContent,"Count: 1");
  } finally {
    window.close();
  }
}

async function checkServer(cwd,template) {
  const probe = createServer().listen(0,"127.0.0.1");
  await once(probe,"listening");
  const {port} = probe.address();
  await new Promise(resolve => probe.close(resolve));
  const origin = "http://127.0.0.1:"+port;
  const child = spawn(process.execPath,["build/main.js"],{
    cwd,env:{...process.env,PORT:String(port),SITE_ORIGIN:origin},stdio:["ignore","pipe","inherit"]
  });
  const exit = once(child,"exit");
  try {
    const [line] = await Promise.race([
      once(child.stdout,"data",{signal:AbortSignal.timeout(15000)}),
      exit.then(() => {throw Error("Starter stopped before listening");})
    ]);
    assert.match(line.toString(),/Listening on/);
    async function request(path) {
      const response = await fetch(origin+path,{signal:AbortSignal.timeout(5000)});
      assert.equal(response.status,200,path);
      return response;
    }
    assert.match(await (await request("/")).text(),/<h1>Welcome to Rivunex<\/h1>/);
    assert.deepEqual(await (await request("/api/health")).json(),{ok:true});
    if(template==="fullstack") {
      assert.deepEqual(await (await request("/api/products")).json(),[{id:1,name:"Sample product"}]);
    }
  } finally {
    child.kill();
    await exit;
  }
}

// Keep starter installs outside both the repository and the packed consumer.
// Only stage the local tarballs reachable from the generated manifest.
export async function testStarters(consumer,report,deps) {
  const cli = join(consumer,"node_modules/@rivunex/cli/dist/bin.js");
  const parent = await mkdtemp(join(tmpdir(),"rivunex-starters-"));
  const packages = new Map(report.packages.map(item=>[item.name,item]));
  const run = (cwd,command,args) => execFileSync(command,args,{cwd,timeout:180000,stdio:"inherit"});
  try {
    for(const template of ["basic","basic-v7","ssg","ssr","fullstack"]) {
      const cwd = join(parent,template);
      run(parent,process.execPath,[cli,"create",template,"--template",template==="basic-v7"?"basic":template]);
      const path = join(cwd,"package.json");
      const pkg = JSON.parse(await readFile(path,"utf8"));
      const required = new Set();
      for(const section of [pkg.dependencies,pkg.devDependencies]) {
        for(const name of Object.keys(section)) {
          if(!name.startsWith("@rivunex/"))continue;
          assert.equal(section[name],report.proposedVersion);
          required.add(name);
          section[name] = deps[name];
        }
      }
      for(const name of required) {
        for(const dependency of packages.get(name).internalDependencies) {
          if(required.has(dependency))continue;
          required.add(dependency);
          pkg.devDependencies[dependency] = deps[dependency];
        }
      }
      if(template==="basic-v7")pkg.devDependencies.vite="7.3.8";
      await writeFile(path,JSON.stringify(pkg,null,2));
      run(cwd,"npm",["install","--ignore-scripts","--no-audit","--no-fund","--strict-peer-deps"]);
      run(cwd,process.execPath,[cli,"doctor"]);
      run(cwd,process.execPath,[cli,"build"]);
      if(template.startsWith("basic")) {
        const vite = JSON.parse(await readFile(join(cwd,"node_modules/vite/package.json"),"utf8"));
        assert.equal(vite.version.split(".")[0],template==="basic-v7"?"7":"8");
        await checkBrowser(cwd);
      } else if(template==="ssg") {
        assert.match(await readFile(join(cwd,"dist/index.html"),"utf8"),/<h1>Welcome to Rivunex<\/h1>/);
      } else {
        await checkServer(cwd,template);
      }
      console.log("Verified starter",template);
    }
  } finally {
    await rm(parent,{recursive:true,force:true});
  }
}
