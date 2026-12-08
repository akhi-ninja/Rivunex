import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {build} from "vite";
import {runtimeBoundaries,boundaryViolation} from "@rivunex/vite";
test("server packages and Node builtins are denied in browser graphs",()=>{
  for(const id of ["@rivunex/server","@rivunex/server/actions","@rivunex/server/security","@rivunex/ssg/isr","@rivunex/runtime-server","@rivunex/router/server","node:fs","fs/promises","/repo/packages/server/dist/actions.js"])assert.ok(boundaryViolation(id,false),id);
  for(const id of ["@rivunex/server/client","@rivunex/server/contracts","/repo/packages/server/dist/client.js","/repo/packages/server/dist/contracts.js","@rivunex/router/dom"])assert.equal(boundaryViolation(id,false),undefined,id);
  assert.equal(boundaryViolation("node:fs",true),undefined);
});
test("runtime filename conventions and custom policies",()=>{
  assert.ok(boundaryViolation("/src/db.server.ts?x",false));
  assert.ok(boundaryViolation("/src/widget.client.tsx",true));
  assert.equal(boundaryViolation("/src/db.server.ts",true),undefined);
  assert.equal(boundaryViolation("/src/widget.client.tsx",false),undefined);
  assert.ok(boundaryViolation("private-sdk",false,{serverOnly:id=>id==="private-sdk"}));
});
async function fixture(run:(root:string)=>Promise<void>){
  const root=await mkdtemp(join(tmpdir(),"rivunex-boundary-"));
  try{await run(root);}finally{await rm(root,{recursive:true,force:true});}
}
test("transitive client import fails production build",()=>fixture(async root=>{
  await writeFile(join(root,"entry.ts"),"export {value} from './shared'");
  await writeFile(join(root,"shared.ts"),"export {value} from './db.server'");
  await writeFile(join(root,"db.server.ts"),"export const value = 42");
  await assert.rejects(build({root,configFile:false,logLevel:"silent",plugins:[runtimeBoundaries()],build:{write:false,lib:{entry:join(root,"entry.ts"),formats:["es"]}}}),/RIV-BOUNDARY-001/);
}));
test("literal dynamic import is checked",()=>fixture(async root=>{
  await writeFile(join(root,"entry.ts"),"export const load = () => import('./db.server')");
  await writeFile(join(root,"db.server.ts"),"export const value = 42");
  await assert.rejects(build({root,configFile:false,logLevel:"silent",plugins:[runtimeBoundaries()],build:{write:false,lib:{entry:join(root,"entry.ts"),formats:["es"]}}}),/RIV-BOUNDARY-001/);
}));
test("SSR graph rejects client-only module",()=>fixture(async root=>{
  await writeFile(join(root,"entry.ts"),"export {value} from './widget.client'");
  await writeFile(join(root,"widget.client.ts"),"export const value = 42");
  await assert.rejects(build({root,configFile:false,logLevel:"silent",plugins:[runtimeBoundaries()],build:{write:false,ssr:join(root,"entry.ts")}}),/RIV-BOUNDARY-001/);
}));
test("allowed server and browser builds",()=>fixture(async root=>{
  await writeFile(join(root,"entry.ts"),"export {value} from './shared'");
  await writeFile(join(root,"shared.ts"),"export const value = 42");
  await build({root,configFile:false,logLevel:"silent",plugins:[runtimeBoundaries()],build:{write:false,lib:{entry:join(root,"entry.ts"),formats:["es"]}}});
  await writeFile(join(root,"entry.ts"),"export {value} from './db.server'");
  await writeFile(join(root,"db.server.ts"),"export const value = 42");
  await build({root,configFile:false,logLevel:"silent",plugins:[runtimeBoundaries()],build:{write:false,ssr:join(root,"entry.ts")}});
}));
