import {test} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {signal} from "@rivunex/core";
import {mount} from "@rivunex/runtime-dom";
import {renderToString} from "@rivunex/runtime-server";
import {themes,inputId} from "@rivunex/ui";
import * as DOM from "@rivunex/ui/dom";
import * as SSR from "@rivunex/ui/server";
test("platform neutral theme tokens and stable input IDs",()=>{
 assert.ok(Object.isFrozen(themes.light));assert.notEqual(themes.light.surface,themes.dark.surface);
 assert.equal(inputId("email-1"),"email-1");assert.throws(()=>inputId("invalid id"));
});
test("DOM button is reactive, native and cleans up listeners",()=>{
 const doc=new JSDOM("<main></main>").window.document,root=doc.querySelector("main")!;
 const label=signal("Save"),disabled=signal(false);let calls=0;
 const dispose=mount(root,()=>DOM.Button({label,disabled,onPress:()=>calls++}),{});
 const button=root.querySelector("button")!;assert.equal(button.type,"button");button.click();assert.equal(calls,1);
 label.set("Saved");assert.equal(button.textContent,"Saved");disabled.set(true);button.click();assert.equal(calls,1);
 dispose();disabled.set(false);button.click();assert.equal(calls,1);assert.equal(root.children.length,0);
});
test("input label, reactive errors and change callback",()=>{
 const win=new JSDOM("<main></main>").window,root=win.document.querySelector("main")!;
 const field=signal(""),error=signal("");
 const dispose=mount(root,()=>DOM.Input({id:"email",label:"Email",value:field,onChange:field.set,error,required:true,type:"email"}),{});
 const input=root.querySelector("input")!;assert.equal(root.querySelector("label")!.htmlFor,"email");
 input.value="a@example.com";input.dispatchEvent(new win.Event("input"));assert.equal(field(),"a@example.com");
 error.set("Invalid email");assert.equal(input.getAttribute("aria-invalid"),"true");assert.equal(input.getAttribute("aria-describedby"),"email-error");
 error.set("");assert.equal(input.getAttribute("aria-describedby"),null);dispose();
});
test("theme mode and layout classes update through direct rendering",()=>{
 const root=new JSDOM("<main></main>").window.document.querySelector("main")!,mode=signal<"light"|"dark">("light");
 const dispose=mount(root,()=>DOM.Theme({mode,children:[DOM.Container({children:[DOM.Stack({direction:"horizontal",wrap:true,gap:"lg",children:[DOM.Text({value:"Hello",variant:"heading",level:1})]})]})]}),{});
 assert.equal(root.querySelector("h1")?.textContent,"Hello");assert.ok(root.querySelector(".rv-gap--lg"));mode.set("dark");assert.equal(root.querySelector(".rv-theme")?.getAttribute("data-rv-theme"),"dark");dispose();
});
test("SSR renders semantic markup and escapes untrusted values",()=>{
 const html=renderToString(()=>SSR.Theme({mode:"dark",children:[SSR.Card({label:"Profile",children:[SSR.Text({value:"<script>",variant:"heading"}),SSR.Input({id:"name",label:"Name",value:'"unsafe"',error:"Required"}),SSR.Button({label:"Save",disabled:true})]})]}),{});
 assert.match(html,/data-rv-theme="dark"/);assert.match(html,/<section[^>]*aria-label="Profile"/);assert.match(html,/&lt;script&gt;/);assert.match(html,/for="name"/);assert.match(html,/value="&quot;unsafe&quot;"/);assert.match(html,/aria-describedby="name-error"/);assert.match(html,/<button[^>]*disabled/);
});
