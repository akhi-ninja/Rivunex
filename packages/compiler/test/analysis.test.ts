import {test} from "node:test";
import assert from "node:assert/strict";
import {analyzeModule,analyzeApplication} from "@rivunex/compiler/analysis";
test("inventory records JSX nesting, component references and locations",()=>{
 const result=analyzeModule('const Card=()=> <p>Card</p>;\nexport function App(){return <main><Card/><button type="button" onClick={()=>{}} disabled={false}>Go</button></main>}');
 assert.equal(result.version,1);assert.equal(result.metrics.componentCount,2);assert.equal(result.metrics.elementCount,4);assert.equal(result.metrics.maxJSXDepth,2);
 assert.deepEqual(result.components.find(c=>c.name==="App")?.componentReferences,["Card"]);
 const main=result.elements.findIndex(e=>e.tag==="main");const button=result.elements.find(e=>e.tag==="button")!;
 assert.equal(button.parent,main);assert.equal(button.component,"App");assert.equal(button.line,2);assert.deepEqual(button.events,["click"]);assert.deepEqual(button.dynamicAttributes,["disabled"]);
});
test("reactive calls are recognized through named aliases and namespace imports",()=>{
 const result=analyzeModule('import {signal as cell} from "@rivunex/core"; import * as R from "@rivunex/reactivity"; const App=()=>{const n=cell(0); R.effect(()=>n()); return <p>{n()}</p>};');
 assert.deepEqual(result.reactiveCalls.map(r=>[r.api,r.component]),[["signal","App"],["effect","App"]]);
});
test("compiler diagnostics retain source spans and target",()=>{
 const result=analyzeModule('const App=()=> <img src="x"/>',{target:"server"});
 assert.equal(result.target,"server");assert.ok(result.diagnostics.some(d=>d.code==="RIV-A11Y-001"&&d.start>=0&&d.end>d.start));
});
test("manifest maps local imports and literal dynamic imports deterministically",()=>{
 const input=[{fileName:"src/App.tsx",source:'import {Card} from "./Card.js"; import type {T} from "./missing"; import {signal} from "@rivunex/core"; export const App=()=> <Card/>; const load=()=>import("./Card")'},{fileName:"src/Card.tsx",source:'export const Card=()=> <p>Card</p>'}];
 const result=analyzeApplication(input);
 assert.deepEqual(result,analyzeApplication([...input].reverse()));
 assert.deepEqual(result.edges,[{from:"src/App.tsx",to:"src/Card.tsx",kind:"import"},{from:"src/App.tsx",to:"src/Card.tsx",kind:"dynamic"}]);
 assert.deepEqual(result.unresolved,[{from:"src/App.tsx",specifier:"@rivunex/core",kind:"import"}]);
});
test("analysis never executes module code and excludes literal attribute values",()=>{
 const result=analyzeModule('throw Error("should never execute"); const App=()=> <div data-secret="private-value"/>');
 assert.equal(result.elements[0].tag,"div");assert.doesNotMatch(JSON.stringify(result),/private-value/);
});
test("invalid project paths, duplicates and source limits are rejected",()=>{
 assert.throws(()=>analyzeApplication([{fileName:"../private.ts",source:""}]),/relative/);
 assert.throws(()=>analyzeApplication([{fileName:"a.ts",source:""},{fileName:"a.ts",source:""}]),/Duplicate/);
 assert.throws(()=>analyzeApplication([{fileName:"a.ts",source:"x".repeat(5000001)}]),/limit/);
});
