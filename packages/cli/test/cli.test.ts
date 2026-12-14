import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,rm,mkdir,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {createProject,projectFiles,templates,doctor,projectCommand} from "@rivunex/cli";
const exec=promisify(execFile);
async function fixture(run:(root:string)=>Promise<void>){
  const root=await mkdtemp(join(tmpdir(),"rivunex-cli-"));try{await run(root);}finally{await rm(root,{recursive:true,force:true});}
}
test("each starter is deterministic with matching scripts and dependencies",()=>{
 for(const template of templates){
   const files=projectFiles("my-app",template);assert.deepEqual(files,projectFiles("my-app",template));
   const pkg=JSON.parse(files["package.json"]);assert.equal(pkg.name,"my-app");assert.equal(pkg.private,true);assert.ok(pkg.scripts.build);assert.ok(pkg.scripts.typecheck);
   assert.ok(Object.keys(pkg.dependencies).some(n=>n.startsWith("@rivunex/")));assert.match(files["README.md"],/developer-preview candidate/);for(const [name,version] of Object.entries({...pkg.dependencies,...pkg.devDependencies}))if(name.startsWith("@rivunex/"))assert.equal(version,"0.1.0-alpha.2");
 }
});
test("basic template uses typed JSX and runtime boundaries",()=>{
 const files=projectFiles("app","basic");
 const {devDependencies}=JSON.parse(files["package.json"]);
 assert.equal(devDependencies.vite,"^8.4.2");
 assert.equal(devDependencies.typescript,"~5.9.3");
 const config=JSON.parse(files["tsconfig.json"]);
 assert.equal(config.compilerOptions.jsxImportSource,"@rivunex/compiler");assert.equal(config.compilerOptions.noEmit,true);assert.match(files["vite.config.mjs"],/runtimeBoundaries/);
});
test("creates project without overwriting any existing destination",()=>fixture(async root=>{
 const dest=join(root,"app");await createProject(dest,"fullstack");
 assert.match(await readFile(join(dest,"src/main.ts"),"utf8"),/api\/products/);
 await assert.rejects(createProject(dest,"basic"),/EEXIST/);
 await mkdir(join(root,"empty"));await assert.rejects(createProject(join(root,"empty")),/EEXIST/);
 assert.match(await readFile(join(dest,"src/main.ts"),"utf8"),/api\/products/);
}));
test("invalid project and template names fail before writes",()=>{
 assert.throws(()=>projectFiles("../bad","basic"));assert.throws(()=>projectFiles("UPPER","basic"));assert.throws(()=>projectFiles("app","unknown" as "basic"));
});
test("doctor reports missing dependencies without executing modules",()=>fixture(async root=>{
 const dest=join(root,"app");await createProject(dest,"basic");const checks=await doctor(dest);
 assert.ok(checks.find(c=>c.name==="Project manifest")?.ok);assert.equal(checks.find(c=>c.name==="@rivunex/core")?.ok,false);
 assert.equal((await doctor(root)).find(c=>c.name==="Project manifest")?.ok,false);
 await writeFile(join(root,"package.json"),"null");assert.equal((await doctor(root)).find(c=>c.name==="Project manifest")?.ok,false);
}));
test("command dispatcher uses only existing allowlisted scripts",()=>fixture(async root=>{
 const dest=join(root,"app");await createProject(dest,"ssg");
 assert.deepEqual(await projectCommand("build",dest),["run","build"]);
 await assert.rejects(projectCommand("dev",dest),/does not define/);
 await assert.rejects(projectCommand("install" as "build",dest),/Unknown/);
}));
test("CLI executable scaffolds and reports help",()=>fixture(async root=>{
 const bin=resolve("packages/cli/dist/bin.js");
 const help=await exec(process.execPath,[bin,"--help"]);assert.match(help.stdout,/rivunex create/);
 await exec(process.execPath,[bin,"create","demo","--template","ssr"],{cwd:root});
 assert.match(await readFile(join(root,"demo","src/main.ts"),"utf8"),/createNodeServer/);
 await assert.rejects(exec(process.execPath,[bin,"create","demo"],{cwd:root}));
}));
test("generated templates typecheck against built workspace packages",async()=>{
 const root=await mkdtemp(resolve(".rivunex-cli-fixture-"));
 try{
   for(const template of templates){
     const dest=join(root,template);await createProject(dest,template);
     await exec(process.execPath,[resolve("node_modules/typescript/bin/tsc"),"--project",join(dest,"tsconfig.json"),"--noEmit"],{cwd:dest});
   }
 }finally{await rm(root,{recursive:true,force:true});}
});
