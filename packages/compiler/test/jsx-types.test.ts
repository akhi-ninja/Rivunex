import {test} from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {join,resolve} from "node:path";
// Use TypeScript's real semantic checker, with a temporary fixture inside the workspace
// so module resolution can find the built declaration files.
async function diagnostics(source:string){
  const root=await mkdtemp(resolve(".rivunex-jsx-types-"));
  try{
    const path=join(root,"fixture.tsx");
    await writeFile(path,source);
    const program=ts.createProgram([path],{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.NodeNext,moduleResolution:ts.ModuleResolutionKind.NodeNext,jsx:ts.JsxEmit.ReactJSX,jsxImportSource:"@rivunex/compiler",strict:true,noEmit:true,skipLibCheck:true,types:[]});
    return ts.getPreEmitDiagnostics(program).map(d=>({code:d.code,message:ts.flattenDiagnosticMessageText(d.messageText," ")}));
  }finally{await rm(root,{recursive:true,force:true});}
}
const prefix='export {};\n';
test("typed JSX accepts HTML, SVG, component props and contextual events",async()=>{
  const errors=await diagnostics(prefix+`
    const Card=(props:{name:string})=><div>{props.name}</div>;
    const view=<><Card name="Rivunex"/><button type="button" onClick={event=>event.clientX}>Click</button><input checked={true}/><svg viewBox="0 0 10 10"><circle cx={5} cy={5} r={2}/></svg><div aria-label="Greeting" data-value={1}/></>;
  `);
  assert.deepEqual(errors,[]);
});
test("typed JSX rejects invalid props, event handlers and unknown tags",async()=>{
  const errors=await diagnostics(prefix+`
    const Card=(props:{name:string})=><div>{props.name}</div>;
    const view=<><Card name={42}/><button type="wrong" onClick="bad"/><input checked="yes"/><unknownwidget/><script/></>;
  `);
  assert.ok(errors.length>=5,JSON.stringify(errors));
  assert.ok(errors.some(e=>e.message.includes("unknownwidget")));
});
test("server and hydration namespaces type their own mount outputs",async()=>{
  for(const [subpath,runtime,type] of [["jsx-server","runtime-server","ServerMount"],["jsx-hydration","hydration","HydrationMount"]]){
    const errors=await diagnostics('/** @jsxImportSource @rivunex/compiler/'+subpath+' */\nimport type {'+type+'} from "@rivunex/'+runtime+'";\nconst view:'+type+'=<div>test</div>;');
    assert.deepEqual(errors,[]);
  }
});
test("element refs infer HTML and SVG node types and reject incompatible refs",async()=>{
  const valid=await diagnostics(prefix+`
    const field:{current:HTMLInputElement|null}={current:null};
    const view=<><input ref={field}/><button ref={node=>node?.focus()}/><svg><circle ref={node=>node?.r.baseVal.value}/></svg></>;
  `);
  assert.deepEqual(valid,[]);
  const invalid=await diagnostics(prefix+`
    const field:{current:HTMLInputElement|null}={current:null};
    const view=<><div ref="bad"/><button ref={field}/><input ref={node=>node?.missing}/></>;
  `);
  assert.ok(invalid.length>=3,JSON.stringify(invalid));
});
