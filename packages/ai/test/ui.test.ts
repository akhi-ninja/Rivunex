import {test} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {effect} from "@rivunex/core";
import {element,fragment,mount,text,type DOMMount} from "@rivunex/runtime-dom";
import {
  AIError,AIUIError,createAI,createAIUIRegistry,createAIUIState,defineAIComponent,generateAIUI,
  type AIUIProps
} from "@rivunex/ai";
import {createModelRouter} from "@rivunex/ai/server";

function card(render=(props:Readonly<{label:string;value:number}>)=>props.label+":"+props.value){
  return defineAIComponent({
    name:"metric",description:"A metric with a short label and finite nonnegative value.",
    example:{label:"Revenue",value:42},
    parse(props){
      if(Object.keys(props).length!==2||typeof props.label!=="string"||props.label.length>80
        ||typeof props.value!=="number"||props.value<0)throw new Error("private invalid props");
      return {label:props.label,value:props.value};
    },render
  });
}
const fixture={version:1,blocks:[{component:"metric",props:{label:"Revenue",value:42}}]};
const input={messages:[{role:"user" as const,content:"Build dashboard"}]};
const equalDocument=(a:unknown,b:unknown)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
const errorCode=(code:AIUIError["code"])=>(error:unknown)=>error instanceof AIUIError&&error.code===code;

test("registry validates JSON and renders typed components; catalog and documents are immutable",()=>{
  const registry=createAIUIRegistry({components:[card()]});
  const parsed=registry.parseJSON(JSON.stringify(fixture));
  equalDocument(parsed,fixture);
  assert.equal(Object.getPrototypeOf(parsed.blocks[0].props),null);
  assert.ok(Object.isFrozen(parsed)&&Object.isFrozen(parsed.blocks)&&Object.isFrozen(parsed.blocks[0].props));
  assert.ok(Object.isFrozen(registry.catalog)&&Object.isFrozen(registry.catalog[0].example));
  assert.deepEqual(registry.render(parsed),["Revenue:42"]);
  assert.match(registry.prompt(),/"name":"metric"/);
  assert.match(registry.prompt(),/"version":1/);
  assert.doesNotMatch(registry.prompt(),/private invalid props/);
  // Mutable caller inputs do not mutate returned documents.
  const original=structuredClone(fixture);
  const validated=registry.parse(original);original.blocks[0].props.value=99;
  assert.deepEqual(registry.render(validated),["Revenue:42"]);
});

test("duplicate and invalid registrations and an invalid catalog example are rejected",()=>{
  assert.throws(()=>createAIUIRegistry({components:[]}),errorCode("invalid"));
  assert.throws(()=>createAIUIRegistry({components:[card(),card()]}),errorCode("invalid"));
  assert.throws(()=>defineAIComponent({name:"<script>",description:"bad",example:{},parse:p=>p,render:p=>p}),errorCode("invalid"));
  assert.throws(()=>defineAIComponent({name:"bad",description:"bad",example:{},parse(){throw new Error("secret");},render:p=>p}),errorCode("invalid-props"));
});

test("schema rejects extra fields, unknown components, invalid props and non-JSON responses",()=>{
  const registry=createAIUIRegistry({components:[card()]});
  for(const invalid of [null,[],{version:2,blocks:[]},{version:1,blocks:[],script:"evil"},
    {version:1,blocks:[{component:"metric",props:{label:"x",value:2},events:{click:"danger"}}]},
    {version:1,blocks:[{component:"metric",props:[]}]}]){
    assert.throws(()=>registry.parse(invalid),errorCode("invalid"));
  }
  assert.throws(()=>registry.parse({version:1,blocks:[{component:"script",props:{}}]}),errorCode("unknown-component"));
  assert.throws(()=>registry.parse({version:1,blocks:[{component:"metric",props:{label:"x",value:-1}}]}),errorCode("invalid-props"));
  assert.throws(()=>registry.parse({version:1,blocks:[{component:"metric",props:{label:"x",value:2,onClick:"run()"}}]}),errorCode("invalid-props"));
  assert.throws(()=>registry.parseJSON("```json\n{}\n```"),errorCode("invalid"));
});

test("reject malformed object graphs without invoking properties or polluting prototypes",()=>{
  const registry=createAIUIRegistry({components:[card()]});
  const wrapper=(props:unknown)=>({version:1,blocks:[{component:"metric",props}]});
  let reads=0;
  const getter={value:1,get label(){reads++;return "bad";}};
  for(const value of [
    getter,Object.assign(Object.create({inherited:true}),{label:"x",value:1}),
    {label:"x",value:Infinity},{label:"x",value:NaN},{label:"x",value:undefined},
    {label:"x",value:()=>2},{label:"x",value:BigInt(2)},{label:"x",value:new Date()},
    {label:"x",value:Symbol("x")},JSON.parse('{"label":"x","value":1,"__proto__":{"polluted":true}}'),
    JSON.parse('{"label":"x","value":1,"constructor":{"prototype":{}}}'),
    {label:"x",value:1,[Symbol("hidden")]:true}
  ])assert.throws(()=>registry.parse(wrapper(value)),errorCode("invalid"));
  const cyc:Record<string,unknown>={label:"x",value:1};cyc.loop=cyc;
  assert.throws(()=>registry.parse(wrapper(cyc)),errorCode("invalid"));
  assert.equal(reads,0);assert.equal(Object.hasOwn(Object.prototype,"polluted"),false);
});

test("bounded document size, nesting, node count and block count fail closed",()=>{
  const registry=createAIUIRegistry({components:[card()],maxDocumentChars:200,maxBlocks:1,maxDepth:5,maxNodes:30});
  assert.throws(()=>registry.parseJSON(" ".repeat(201)),errorCode("limit"));
  assert.throws(()=>registry.parse({version:1,blocks:[...fixture.blocks,...fixture.blocks]}),errorCode("limit"));
  assert.throws(()=>registry.parse({version:1,blocks:[{component:"metric",props:{label:"a".repeat(500),value:1}}]}),errorCode("limit"));
  assert.throws(()=>registry.parse({version:1,blocks:[{component:"metric",props:{label:{x:{x:{x:{x:1}}}},value:1}}]}),errorCode("limit"));
  const loose=defineAIComponent({name:"loose",description:"Test",example:{},parse:p=>p,render:p=>p});
  const bounded=createAIUIRegistry({components:[loose],maxNodes:10});
  assert.throws(()=>bounded.parse({version:1,blocks:[{component:"loose",props:{rows:Array(20).fill(1)}}]}),errorCode("limit"));
  assert.throws(()=>createAIUIRegistry({components:[card()],maxDepth:1000}),errorCode("invalid"));
});

test("entire document validates before rendering any view; render failures are sanitized",()=>{
  let count=0;
  const registry=createAIUIRegistry({components:[card(props=>{count++;return props.label;})]});
  assert.throws(()=>registry.render({version:1,blocks:[...fixture.blocks,{component:"missing",props:{}}]}),errorCode("unknown-component"));
  assert.throws(()=>registry.render({version:1,blocks:[...fixture.blocks,{component:"metric",props:{label:3,value:1}}]}),errorCode("invalid-props"));
  assert.equal(count,0);
  registry.parse(fixture);assert.equal(count,0);
  assert.deepEqual(registry.render(fixture),["Revenue"]);assert.equal(count,1);
  const failure=createAIUIRegistry({components:[card(()=>{throw new Error("secret");})]});
  assert.throws(()=>failure.render(fixture),e=>errorCode("render-error")(e)&&!(e as Error).message.includes("secret"));
});

test("real Rivunex DOM mounting displays model text without executing markup",()=>{
  const dom=new JSDOM("<main></main>");
  const component=defineAIComponent({
    name:"note",description:"Safe text",example:{body:"Hello"},
    parse(props){if(Object.keys(props).length!==1||typeof props.body!=="string")throw Error();return {body:props.body};},
    render:props=>element("article",{},[text(props.body)])
  });
  const registry=createAIUIRegistry<DOMMount>({components:[component]});
  const body='<img src=x onerror="window.pwned=true"><script>window.pwned=true</script>';
  const views=registry.render({version:1,blocks:[{component:"note",props:{body}}]});
  const host=dom.window.document.querySelector("main")!;
  const dispose=mount(host,()=>fragment(views),{});
  assert.equal(host.textContent,body);assert.equal(host.querySelector("script,img"),null);
  assert.equal(Object.hasOwn(dom.window,"pwned"),false);
  dispose();assert.equal(host.textContent,"");dom.window.close();
});

test("generateAIUI adds a single system catalog, forwards usage and never invokes renderer",async()=>{
  let rendered=0;
  const registry=createAIUIRegistry({components:[card(props=>{rendered++;return props.label;})]});
  const ai=createModelRouter({routes:[{name:"fixture",model:"demo",provider:{async generate(request){
    assert.equal(request.messages.length,2);
    assert.equal(request.messages[0].role,"system");assert.match(request.messages[0].content,/Trusted dashboard policy/);
    assert.match(request.messages[0].content,/"name":"metric"/);assert.equal(request.messages[1].content,"Build dashboard");
    assert.equal(request.maxOutputTokens,120);
    return {text:JSON.stringify(fixture),usage:{outputTokens:22}};
  }}}]});
  const result=await generateAIUI(ai,registry,{messages:[{role:"system",content:"Trusted dashboard policy"},...input.messages],maxOutputTokens:120});
  equalDocument(result.document,fixture);assert.equal(result.usage?.outputTokens,22);assert.equal(rendered,0);
  await assert.rejects(generateAIUI(ai,registry,{messages:[...input.messages,{role:"system",content:"extra"}]}),e=>e instanceof AIError&&e.code==="invalid-request");
});

test("reactive generative UI exposes only complete validated documents, then clears and disposes",async()=>{
  const registry=createAIUIRegistry({components:[card()]});
  let raw=JSON.stringify(fixture);
  const ai=createAI({model:"demo",provider:{async generate(){return {text:raw,usage:{outputTokens:4}};}}});
  const ui=createAIUIState(ai,registry),seen:string[]=[];
  const stop=effect(()=>{seen.push(ui.status()+":"+String(ui.document()?.blocks.length??0));});
  assert.equal(await ui.run(input),"complete");equalDocument(ui.document(),fixture);assert.equal(ui.usage()?.outputTokens,4);
  assert.ok(seen.includes("running:0")&&seen.includes("complete:1"));
  raw='{"version":1,"blocks":[{"component":"not-registered","props":{}}]}';
  assert.equal(await ui.run(input),"error");assert.equal(ui.document(),undefined);assert.match(ui.error()!,/not registered/);
  ui.reset();assert.equal(ui.status(),"idle");assert.equal(ui.error(),undefined);
  stop();ui.dispose();await assert.rejects(ui.run(input),/disposed/);
});

test("cancelled, replaced and disposed requests cannot commit late results",async()=>{
  const registry=createAIUIRegistry({components:[card()]});
  const resolvers:((value:{text:string})=>void)[]=[];
  const ai=createAI({model:"demo",provider:{generate(){return new Promise(resolve=>resolvers.push(resolve));}}});
  const ui=createAIUIState(ai,registry);
  const first=ui.run(input),second=ui.run(input);
  const next={version:1,blocks:[{component:"metric",props:{label:"New",value:2}}]};
  resolvers[1]({text:JSON.stringify(next)});assert.equal(await second,"complete");
  resolvers[0]({text:JSON.stringify(fixture)});assert.equal(await first,"cancelled");equalDocument(ui.document(),next);
  const third=ui.run(input);ui.cancel();resolvers[2]({text:JSON.stringify(fixture)});
  assert.equal(await third,"cancelled");assert.equal(ui.status(),"cancelled");assert.equal(ui.document(),undefined);
  const fourth=ui.run(input);ui.dispose();resolvers[3]({text:JSON.stringify(fixture)});
  assert.equal(await fourth,"cancelled");assert.equal(ui.document(),undefined);
});


test("sparse arrays, custom fields and accessors cannot enter JSON data",()=>{
  const component=defineAIComponent({name:"list",description:"List",example:{rows:[]},parse:(p:AIUIProps)=>p,render:p=>p});
  const registry=createAIUIRegistry({components:[component]});
  const wrap=(rows:unknown)=>({version:1,blocks:[{component:"list",props:{rows}}]});
  const sparse=new Array(3);
  const extra=Object.assign([1,2],{custom:"x"});
  let reads=0;const accessor=[1];Object.defineProperty(accessor,"0",{enumerable:true,get(){reads++;return 2;}});
  for(const rows of [sparse,extra,accessor])assert.throws(()=>registry.parse(wrap(rows)),errorCode("invalid"));
  assert.equal(reads,0);
});

test("a completion effect can start the next document without stale state overwrites",async()=>{
  const registry=createAIUIRegistry({components:[card()]});
  const secondFixture={version:1,blocks:[{component:"metric",props:{label:"Next",value:8}}]};
  const ai=createAI({model:"demo",provider:{async generate(request){
    return {text:JSON.stringify(request.messages.at(-1)?.content==="next"?secondFixture:fixture)};
  }}});
  const ui=createAIUIState(ai,registry);
  let next:Promise<unknown>|undefined,started=false;
  const stop=effect(()=>{
    if(ui.status()==="complete"&&!started){started=true;next=ui.run({messages:[{role:"user",content:"next"}]});}
  });
  assert.equal(await ui.run(input),"complete");await next;
  equalDocument(ui.document(),secondFixture);stop();ui.dispose();
});
