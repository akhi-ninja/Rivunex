import {test} from "node:test";
import assert from "node:assert/strict";
import {createDevCompiler} from "../src/dev.ts";

const source="export const App = () => <h1>Hello</h1>";
test("development transforms reuse exact inputs and invalidate edits",()=>{
  const compile=createDevCompiler(4);
  const dom=compile(source,"App.tsx","dom");
  assert.equal(compile(source,"App.tsx","dom"),dom);
  assert.match(compile(source,"App.tsx","server").code!,/@rivunex\/runtime-server/);
  assert.match(compile(source,"App.tsx","hydration").code!,/@rivunex\/hydration/);
  assert.notEqual(compile(source,"Other.tsx","dom"),dom);
  assert.match(compile(source.replace("Hello","Changed"),"App.tsx","dom").code!,/Changed/);
  assert.notEqual(compile(source,"App.tsx","dom"),dom);
});

test("cache bounds, opt-out and failure recovery",()=>{
  const compile=createDevCompiler(2);
  const a=compile(source,"A.tsx","dom"),b=compile(source,"B.tsx","dom");
  assert.equal(compile(source,"A.tsx","dom"),a);
  compile(source,"C.tsx","dom");
  assert.notEqual(compile(source,"B.tsx","dom"),b);
  const invalid="const A = () => <div {...props}/>";
  const failure=compile(invalid,"A.tsx","dom");
  assert.equal(failure.code,null);
  assert.notEqual(compile(invalid,"A.tsx","dom"),failure);
  assert.ok(compile(source,"A.tsx","dom").code);
  const off=createDevCompiler(0);
  assert.notEqual(off(source,"A.tsx","dom"),off(source,"A.tsx","dom"));
  assert.throws(()=>createDevCompiler(-1),RangeError);
});
