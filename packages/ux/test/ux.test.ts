import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,rm,symlink} from "node:fs/promises";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {execFileSync} from "node:child_process";
import {JSDOM} from "jsdom";
import {build} from "vite";
import {rivunex,runtimeBoundaries} from "@rivunex/vite";
import {createAI,type AIProvider} from "@rivunex/ai";
import {createModelRouter,AIUnavailableError} from "@rivunex/ai/server";
import {parseUXDocument,parseUXJSON,exportUXSource,renderUXPreview,UXError,type UXDocument} from "@rivunex/ux";
import {createUXEngine,type UXProvider} from "@rivunex/ux/server";

const hostile='<img src="https://unwanted.test/pixel" onerror="alert(1)"> {globalThis.something()} </style><script>alert(1)</script>';
const input:UXDocument={version:1,title:hostile,subtitle:"Illustrative prototype",theme:{background:"#edf2f8",surface:"#ffffff",text:"#172033",muted:"#475569",accent:"#4338ca",onAccent:"#ffffff",radius:"medium",density:"comfortable"},sections:[
  {kind:"hero",heading:"Hero",body:hostile,action:"Start"},
  {kind:"metrics",heading:"Metrics",items:[{label:"Sample",value:"42",detail:"Example"}]},
  {kind:"cards",heading:"Cards",items:[{title:"One",body:hostile,action:""}]},
  {kind:"table",heading:"Data",columns:["Label","Value"],rows:[["A",hostile]]},
  {kind:"form",heading:"Intake",fields:[{label:"Email",type:"email",placeholder:hostile},{label:"Note",type:"textarea",placeholder:"Describe"}],action:"Submit"},
  {kind:"text",heading:"Text",body:hostile}
]};
const json=JSON.stringify(input);
test("schema snapshots, validates all block kinds and freezes the result",()=>{
  const value=parseUXJSON(json);assert.deepEqual(value,input);assert.notEqual(value,input);
  assert.ok(Object.isFrozen(value)&&Object.isFrozen(value.theme)&&Object.isFrozen(value.sections)&&Object.isFrozen(value.sections[1]));
  const mut=structuredClone(input);const parsed=parseUXDocument(mut);
  (mut.theme as {text:string}).text="#000000";assert.equal(parsed.theme.text,input.theme.text);
});
test("schema rejects unknown keys, symbols, accessors, prototypes, invalid colors and malformed rows",()=>{
  let invoked=0;
  const getter={...input};Object.defineProperty(getter,"title",{get(){invoked++;return "secret";},enumerable:true});
  const array=structuredClone(input.sections) as unknown[];Object.defineProperty(array,"0",{get(){invoked++;return input.sections[0];},enumerable:true});
  const bad=[
    {...input,version:2},{...input,html:"<script>"},{...input,[Symbol()]:1},
    Object.assign(Object.create({polluted:true}),input),getter,{...input,sections:array},
    {...input,theme:{...input.theme,accent:"#fff;url(https://attacker.test)"}},
    {...input,theme:{...input.theme,text:"#eeeeee"}},
    {...input,theme:{...input.theme,onAccent:"#4338ca"}},
    {...input,sections:[{kind:"script",heading:"Unsafe",body:"x"}]},
    {...input,sections:[{kind:"form",heading:"Unsafe",fields:[{label:"Password",type:"password",placeholder:"x"}],action:"Submit"}]},
    {...input,sections:[{kind:"table",heading:"X",columns:["One","Two"],rows:[["Only one"]]}]},
    {...input,sections:Array(9).fill(input.sections[0])},
    {...input,title:"a".repeat(121)}
  ];
  for(const value of bad)assert.throws(()=>parseUXDocument(value),UXError);
  assert.equal(invoked,0);
  assert.throws(()=>parseUXJSON(" ".repeat(48001)),(e:unknown)=>e instanceof UXError&&e.code==="limit");
  assert.throws(()=>parseUXJSON("not JSON"),UXError);
});
test("preview escapes untrusted content and blocks actions and network resources",()=>{
  const {window}=new JSDOM(renderUXPreview(input));const doc=window.document;
  assert.equal(doc.querySelector("h1")?.textContent,hostile);
  assert.equal(doc.querySelector("input")?.placeholder,hostile);
  assert.equal(doc.querySelectorAll("img,script,iframe,a,form,link").length,0);
  assert.equal(doc.querySelectorAll("button:not([disabled]),input:not([readonly]),textarea:not([readonly])").length,0);
  assert.ok(doc.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute("content")?.includes("default-src 'none'"));
  assert.equal(doc.querySelectorAll("style").length,1);
  assert.ok(!doc.querySelector("style")!.textContent!.includes("unwanted.test"));
  assert.equal(doc.querySelectorAll("th[scope=col]").length,2);
  assert.equal(doc.querySelectorAll("label").length,2);
  window.close();
});
test("exported TSX typechecks, builds with Rivunex, and renders the same literal content",async()=>{
  const files=exportUXSource(input);const root=await mkdtemp(join(tmpdir(),"rivunex-ux-export-"));
  try{
    await symlink(resolve("node_modules"),join(root,"node_modules"),"dir");
    await writeFile(join(root,"Experience.tsx"),files.tsx);
    await writeFile(join(root,"experience.css"),files.css);
    await writeFile(join(root,"main.tsx"),'import {Experience} from "./Experience";\nimport {mount} from "@rivunex/runtime-dom";\nmount(document.body,Experience,{});');
    await writeFile(join(root,"tsconfig.json"),JSON.stringify({compilerOptions:{target:"ES2022",module:"ESNext",moduleResolution:"Bundler",jsx:"react-jsx",jsxImportSource:"@rivunex/compiler",strict:true,noEmit:true,skipLibCheck:true,types:[]},include:["*.tsx"]}));
    execFileSync(process.execPath,[resolve("node_modules/typescript/bin/tsc"),"-p",join(root,"tsconfig.json")],{stdio:"pipe",timeout:20000});
    const result=await build({root,configFile:false,logLevel:"silent",plugins:[runtimeBoundaries(),rivunex()],build:{write:false,lib:{entry:join(root,"main.tsx"),formats:["iife"],name:"UXExport",cssFileName:"experience"}}});
    const output=(Array.isArray(result)?result[0]:result as any).output;
    const js=output.find((file:any)=>file.type==="chunk");
    assert.ok(js);const {window}=new JSDOM("<body></body>",{runScripts:"outside-only"});
    window.eval(js.code);assert.equal(window.document.querySelector("h1")?.textContent,hostile);
    assert.equal(window.document.querySelectorAll("script,img").length,0);
    assert.equal(window.document.querySelector("input")?.placeholder,hostile);
    window.close();
  }finally{await rm(root,{recursive:true,force:true});}
});
test("server engine supports revisions, model router, traces, cancellation and generic errors",async()=>{
  let prompt="",attempts=0;
  const adapter:AIProvider={async generate(req){attempts++;prompt=req.messages.at(-1)!.content;return {text:json,usage:{outputTokens:14}};}};
  const router=createModelRouter({routes:[{name:"primary",model:"fixture",provider:{async generate(){throw new AIUnavailableError();}}},{name:"backup",model:"fixture",provider:adapter}],fallbackOnUnavailable:true});
  const ux=createUXEngine({client:router});const result=await ux.generate({prompt:"Design a dashboard"});
  assert.deepEqual(result.document,input);assert.equal(result.usage?.outputTokens,14);assert.equal(attempts,1);
  await ux.generate({prompt:"Use a compact design",previous:result.document});
  assert.deepEqual(JSON.parse(prompt),{brief:"Use a compact design",previous:input});
  const abort=new AbortController();abort.abort();
  await assert.rejects(ux.generate({prompt:"x",signal:abort.signal}),{code:"aborted"});assert.equal(attempts,2);
  await assert.rejects(ux.generate({prompt:"x".repeat(4001)}),{code:"invalid-request"});
  const bad=createUXEngine({provider:"custom",model:"fixture",adapter:{async generate(){return {text:'{"version":2}'};}}});
  await assert.rejects(bad.generate({prompt:"x"}),{code:"invalid-document"});
  const failure=createUXEngine({provider:"custom",model:"fixture",adapter:{async generate(){throw Error("secret provider detail");}}});
  await assert.rejects(failure.generate({prompt:"x"}),e=>e instanceof UXError&&!e.message.includes("secret"));
});
test("OpenAI, Claude, Gemini, local and compatible adapters through the same generation API",async()=>{
  const frames=(...events:unknown[])=>events.map(event=>"data: "+JSON.stringify(event)+"\n\n").join("");
  const completion=frames({choices:[{delta:{content:json},finish_reason:null}]},{choices:[{delta:{},finish_reason:"stop"}]})+"data: [DONE]\n\n";
  const mocks=[
    {provider:"openai",host:"api.openai.com",body:completion},
    {provider:"anthropic",host:"api.anthropic.com",body:frames({type:"message_start",message:{usage:{input_tokens:1}}},{type:"content_block_delta",delta:{type:"text_delta",text:json}},{type:"message_delta",delta:{stop_reason:"end_turn"},usage:{output_tokens:2}},{type:"message_stop"})},
    {provider:"gemini",host:"generativelanguage.googleapis.com",body:frames({candidates:[{content:{parts:[{text:json}]},finishReason:"STOP"}]})},
    {provider:"local",host:"127.0.0.1",body:completion},
    {provider:"compatible",host:"trusted.example.test",body:JSON.stringify({choices:[{message:{content:json},finish_reason:"stop"}]})}
  ] as const;
  for(const item of mocks){
    let request:Request|undefined;
    const fetch:typeof globalThis.fetch=async(url,init)=>{
      request=new Request(url,init);
      return new Response(item.body,{headers:{"content-type":item.provider==="compatible"?"application/json":"text/event-stream"}});
    };
    const config={provider:item.provider,model:"fixture-model",apiKey:"fixture-secret",fetch,...(item.provider==="compatible"?{endpoint:"https://trusted.example.test/v1/chat/completions"}:{})} as UXProvider;
    const result=await createUXEngine(config).generate({prompt:"Design interface"});
    assert.deepEqual(result.document,input,item.provider);
    assert.equal(new URL(request!.url).hostname,item.host);
    assert.equal(request!.headers.get("authorization"),item.provider==="local"||item.provider==="anthropic"||item.provider==="gemini"?null:"Bearer fixture-secret");
    assert.match(await request!.text(),/Design interface/);
  }
});
test("UX server endpoint is blocked by the existing client bundler boundary",async()=>{
  const root=await mkdtemp(join(tmpdir(),"rivunex-ux-boundary-"));
  try{
    await symlink(resolve("node_modules"),join(root,"node_modules"),"dir");
    await writeFile(join(root,"entry.ts"),'export {createUXEngine} from "@rivunex/ux/server";');
    await assert.rejects(build({root,configFile:false,logLevel:"silent",plugins:[runtimeBoundaries()],build:{write:false,lib:{entry:join(root,"entry.ts"),formats:["es"]}}}),/RIV-BOUNDARY-001/);
  }finally{await rm(root,{recursive:true,force:true});}
});
