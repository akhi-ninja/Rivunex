import {test} from "node:test";
import assert from "node:assert/strict";
import {createNativeNavigation,NativeScreenView,openNativeLink} from "@rivunex/native/navigation";
import {mountNative,nativeElement,type NativeHost,type NativeValue} from "@rivunex/native";
import {onDispose} from "@rivunex/core";
test("stack navigation, params and back",()=>{
 const nav=createNativeNavigation({screens:["Home","Details"],initial:"Home"});assert.equal(nav.canGoBack(),false);
 const params={id:"1"};assert.equal(nav.push("Details",params),true);params.id="2";assert.equal(nav.current().params.id,"1");
 assert.equal(nav.back(),true);assert.equal(nav.current().name,"Home");assert.equal(nav.back(),false);
 nav.replace("Details");assert.equal(nav.stack().length,1);nav.reset("Home");nav.dispose();assert.throws(()=>nav.push("Details"),/disposed/);
});
test("guards, unknown screens and stack limits",()=>{
 const nav=createNativeNavigation({screens:["Home","Details","Blocked"],initial:"Home",maxDepth:2,guard:(_f,t)=>t.name!=="Blocked"});
 assert.equal(nav.push("Blocked"),false);assert.throws(()=>nav.push("Unknown"),/Unknown/);nav.push("Details");assert.throws(()=>nav.push("Home"),/limit/);
 assert.equal(nav.current().name,"Details");
});
test("link resolver is explicit and rejects malformed link",()=>{
 const nav=createNativeNavigation({screens:["Home","Details"],initial:"Home"});
 assert.equal(openNativeLink(nav,"app://details",link=>link==="app://details"?{name:"Details"}:null),true);
 assert.equal(openNativeLink(nav,"https://unknown.example",()=>null),false);assert.throws(()=>openNativeLink(nav,"bad\nlink",()=>null),/Invalid/);
});
test("screen view mounts current screen and disposes old owners",()=>{
 type Node={children:Node[];props:Record<string,NativeValue>};
 const node=():Node=>({children:[],props:{}}),root=node();
 const host:NativeHost<Node>={platform:"test",protocolVersion:1,create:node,set(h,k,v){h.props[k]=v;},insert(p,c){p.children.push(c);},remove(p,c){p.children.splice(p.children.indexOf(c),1);},destroy(h){assert.equal(h.children.length,0);},listen(){return()=>{};}};
 const nav=createNativeNavigation({screens:["Home","Details"],initial:"Home"});let cleanups=0;
 const view=(label:string)=>()=>{onDispose(()=>cleanups++);return nativeElement<Node>("text",{props:{text:label}});};
 const stop=mountNative(host,root,()=>NativeScreenView(nav,{Home:view("home"),Details:view("details")}),{});
 assert.equal(root.children[0].props.text,"home");nav.push("Details");assert.equal(root.children.length,1);assert.equal(root.children[0].props.text,"details");assert.equal(cleanups,1);
 nav.back();assert.equal(root.children[0].props.text,"home");stop();assert.equal(cleanups,3);assert.equal(root.children.length,0);
});
