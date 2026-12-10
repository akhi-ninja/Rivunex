import {test} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {auditDOM,contrast,assertAccessibility} from "@rivunex/a11y";
import {auditSource} from "@rivunex/a11y/source";
import {themes} from "@rivunex/ui";
import * as UI from "@rivunex/ui/server";
import {renderToString} from "@rivunex/runtime-server";
test("contrast uses unrounded ratios and validates opaque colors",()=>{
 assert.equal(contrast("#000000","#ffffff").ratio,21);
 assert.equal(contrast("#ffffff","#ffffff").aaNormal,false);
 assert.throws(()=>contrast("#fff","#000000"));
 for(const theme of Object.values(themes)){assert.ok(contrast(theme.text,theme.surface).aaNormal);assert.ok(contrast(theme.onPrimary,theme.primary).aaNormal);assert.ok(contrast(theme.onDanger,theme.danger).aaNormal);}
});
test("DOM reports missing names, alt and broken ARIA references",()=>{
 const doc=new JSDOM('<img src="x"><button></button><input aria-describedby="missing"><div aria-expanded="wrong"></div>').window.document;
 const result=auditDOM(doc);assert.equal(result.errors,3);assert.equal(result.reviews,2);
 assert.throws(()=>assertAccessibility(result),/3 errors/);
});
test("DOM reports heading, duplicate ID and keyboard review issues",()=>{
 const doc=new JSDOM('<h1>Title</h1><h3>Sub</h3><div id="a"></div><div id="a"></div><div role="button" tabindex="2">Go</div><div role="button">Go</div>').window.document;
 const result=auditDOM(doc);assert.equal(result.errors,0);assert.equal(result.reviews,4);assertAccessibility(result);assert.throws(()=>assertAccessibility(result,{failOnReview:true}));
});
test("label associations, decorative images and native controls pass initial heuristics",()=>{
 const doc=new JSDOM('<label for="email">Email</label><input id="email"><img alt=""><button>Save</button><a href="/">Home</a><input type="submit"><div hidden><button></button></div>').window.document;
 assert.equal(auditDOM(doc).findings.length,0);
});
test("source findings include existing compiler diagnostics and keyboard review",()=>{
 const result=auditSource('const App=()=> <main><img src="x"/><button>Go</button><div onClick={()=>{}}>Go</div><input/></main>',"App.tsx");
 assert.equal(result.errors,1);assert.equal(result.reviews,3);assert.ok(result.findings.every(f=>f.location.startsWith("App.tsx:")));
});
test("UI server controls satisfy the initial DOM checks",()=>{
 const html=renderToString(()=>UI.Theme({mode:"light",children:[UI.Text({value:"Profile",variant:"heading",level:1}),UI.Input({id:"name",label:"Name",value:"",error:"Required"}),UI.Button({label:"Save"})]}),{});
 assert.equal(auditDOM(new JSDOM(html).window.document).findings.length,0);
});
