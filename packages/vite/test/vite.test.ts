import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {build} from "vite";
import {rivunex} from "@rivunex/vite";

test("Vite builds hydration and server targets",async()=>{
  const root=await mkdtemp(join(tmpdir(),"rivunex-vite-"));
  try{
    const entry=join(root,"App.tsx");
    await writeFile(entry,"export default () => <h1>Hello</h1>");
    for(const ssr of [false,true]){
      const runtime=ssr?"@rivunex/runtime-server":"@rivunex/hydration";
      const output=await build({configFile:false,root,logLevel:"silent",plugins:[rivunex({clientTarget:"hydration"})],build:{ssr:ssr?entry:false,write:false,minify:false,rollupOptions:{input:entry,external:[runtime]}}});
      const results=Array.isArray(output)?output:[output];
      assert.ok(results.some(result=>"output" in result&&result.output.some(chunk=>chunk.type==="chunk"&&chunk.code.includes(runtime))));
    }
  }finally{await rm(root,{recursive:true,force:true});}
});
test("production build lowers JSX and emits JavaScript",async()=>{
  const root=await mkdtemp(join(tmpdir(),"rivunex-build-"));
  try{
    await writeFile(join(root,"entry.tsx"),"export default () => <main>Build</main>");
    const output=await build({configFile:false,root,logLevel:"silent",plugins:[rivunex()],build:{write:false,minify:false,lib:{entry:join(root,"entry.tsx"),formats:["es"]},rollupOptions:{external:[ "@rivunex/runtime-dom" ]}}});
    const results=Array.isArray(output)?output:[output];
    assert.ok(results.some(result=>"output" in result&&result.output.some(chunk=>chunk.type==="chunk"&&chunk.code.includes("@rivunex/runtime-dom"))));
  }finally{await rm(root,{recursive:true,force:true});}
});
test("compiler errors reach Vite build diagnostics",async()=>{
  const root=await mkdtemp(join(tmpdir(),"rivunex-error-"));
  try{
    await writeFile(join(root,"entry.tsx"),"export default () => (\n  <div {...{id:'x'}} />\n)");
    await assert.rejects(build({configFile:false,root,logLevel:"silent",plugins:[rivunex()],build:{write:false,lib:{entry:join(root,"entry.tsx"),formats:["es"]}}}),(error:unknown)=>{
      // Vite 8 wraps plugin diagnostics in a Rolldown aggregate error.
      type Diagnostic = {message:string;loc:{line:number;column:number};frame:string};
      const failure = error as Diagnostic & {errors?:Diagnostic[]};
      const diagnostic = failure.errors?.[0] ?? failure;
      assert.match(diagnostic.message,/RIV-COMP-001.*Pass attributes individually/);
      assert.equal(diagnostic.loc.line,2);
      assert.equal(diagnostic.loc.column,7);
      assert.match(diagnostic.frame,/\^/);
      return true;
    });
  }finally{await rm(root,{recursive:true,force:true});}
});
