import {test} from "node:test";
import assert from "node:assert/strict";
import {signal,onDispose,onMount} from "@rivunex/core";
import {mountNative,nativeElement,nativeFragment,nativeChild,type NativeHost,type NativeValue,type NativeEvent,type ViewKind} from "@rivunex/native";
import {createNativeUI} from "@rivunex/native/ui";
type Handle={kind:ViewKind;props:Map<string,NativeValue>;children:Handle[];listeners:Map<string,(event:NativeEvent)=>void>;destroyed:boolean};
function fixture(){
 const log:string[]=[];
 const node=(kind:ViewKind):Handle=>({kind,props:new Map(),children:[],listeners:new Map(),destroyed:false});
 const root=node("view");
 const host:NativeHost<Handle>={protocolVersion:1,platform:"test",create(kind){log.push("create:"+kind);return node(kind);},set(h,k,v){assert.equal(h.destroyed,false);h.props.set(k,v);},insert(p,c,b){p.children.splice(b?p.children.indexOf(b):p.children.length,0,c);},remove(p,c){const i=p.children.indexOf(c);assert.ok(i>=0);p.children.splice(i,1);},destroy(h){assert.equal(h.children.length,0);assert.equal(h.listeners.size,0);h.destroyed=true;log.push("destroy:"+h.kind);},listen(h,e,fn){h.listeners.set(e,fn);return()=>{h.listeners.delete(e);};}};
 return {host,root,log};
}
test("native host receives direct reactive property updates and releases owned views",()=>{
 const {host,root,log}=fixture(),value=signal("one");
 const dispose=mountNative(host,root,()=>nativeElement<Handle>("view",{},[nativeElement<Handle>("text",{bindings:{text:value}})]),{});
 const view=root.children[0],text=view.children[0];assert.equal(text.props.get("text"),"one");value.set("two");assert.equal(text.props.get("text"),"two");
 dispose();dispose();value.set("three");assert.equal(root.children.length,0);assert.equal(text.props.get("text"),"two");assert.deepEqual(log.filter(e=>e.startsWith("destroy")),["destroy:text","destroy:view"]);
});
test("universal button and input handle native events and disabled state",()=>{
 const {host,root}=fixture(),ui=createNativeUI<Handle>(),disabled=signal(false),value=signal("");let clicks=0;
 const stop=mountNative(host,root,()=>ui.Stack({children:[ui.Button({label:"Go",disabled,onPress:()=>clicks++}),ui.Input({id:"email",label:"Email",value,onChange:v=>value.set(v)})]}),{});
 const [button,input]=root.children[0].children;const press=button.listeners.get("press")!;
 press({type:"press"});assert.equal(clicks,1);disabled.set(true);press({type:"press"});assert.equal(clicks,1);
 input.listeners.get("change")!({type:"change",value:"hello"});assert.equal(value(),"hello");assert.equal(input.props.get("value"),"hello");assert.equal(input.props.get("accessibilityLabel"),"Email");
 stop();disabled.set(false);press({type:"press"});assert.equal(clicks,1);
});
test("native component ownership and fragments preserve hierarchy",()=>{
 const {host,root}=fixture();let cleaned=0;
 const stop=mountNative(host,root,()=>nativeFragment<Handle>([nativeChild(()=>{onDispose(()=>cleaned++);return nativeElement<Handle>("text",{props:{text:"a"}});},{}),nativeElement<Handle>("text",{props:{text:"b"}})]),{});
 assert.deepEqual(root.children.map(c=>c.props.get("text")),["a","b"]);stop();assert.equal(cleaned,1);
});
test("invalid native property and failed mount release prior resources",()=>{
 const {host,root,log}=fixture();
 assert.throws(()=>mountNative(host,root,()=>nativeElement<Handle>("view",{},[nativeElement<Handle>("text",{props:{text:"ok"}}),nativeElement<Handle>("text",{props:{unknown:"bad"}})]),{}),/Unsupported native property/);
 assert.equal(root.children.length,0);assert.equal(log.filter(e=>e.startsWith("create")).length,log.filter(e=>e.startsWith("destroy")).length);
});
test("native protocol compatibility and unsupported controls fail explicitly",()=>{
 const {host,root}=fixture();
 assert.throws(()=>mountNative({...host,protocolVersion:2 as 1},root,()=>nativeElement<Handle>("view"),{}),/protocol/);
 assert.throws(()=>createNativeUI<Handle>().Button({label:"Submit",type:"submit"}),/explicit submit/);
 assert.throws(()=>nativeElement<Handle>("text",{},[nativeElement<Handle>("view")]),/containers/);
});
test("theme, layout and accessibility properties are expressed without DOM",()=>{
 const {host,root}=fixture(),ui=createNativeUI<Handle>(),mode=signal<"light"|"dark">("light");
 const stop=mountNative(host,root,()=>ui.Theme({mode,children:[ui.Stack({direction:"horizontal",gap:"lg",wrap:true,children:[ui.Text({value:"Title",variant:"heading",level:1})]})]}),{});
 const theme=root.children[0],stack=theme.children[0];assert.equal(stack.props.get("gap"),24);assert.equal(stack.props.get("wrap"),true);assert.equal(stack.children[0].props.get("headingLevel"),1);
 mode.set("dark");assert.equal(theme.props.get("theme"),"dark");stop();
});

test("native child mount observes the inserted view and releases it once",()=>{
  const {host,root}=fixture(), events:string[]=[];
  const stop=mountNative(host,root,()=>{
    onMount(()=>{events.push("root");});
    return nativeChild<Handle,{}>(()=>{
      onMount(()=>{
        assert.equal(root.children[0].kind,"view");
        events.push("child");return ()=>events.push("released");
      });
      return nativeElement<Handle>("view",{});
    },{});
  },{});
  stop();stop();assert.deepEqual(events,["child","root","released"]);
});

import {nativeList} from "@rivunex/native";
import {nativeScroll, nativeImage} from "@rivunex/native/ui";
import {startNativeApplication} from "@rivunex/native/application";
import {createNativeNavigation} from "@rivunex/native/navigation";

test("keyed list moves retained views and disposes removed rows and failed additions",()=>{
  const {host,root}=fixture();
  const data=signal([{id:"a",v:"one"},{id:"b",v:"two"}]);
  const list=nativeList<Handle,{id:string;v:string}>(data,x=>x.id,read=>{
    if(read().id==="bad")throw Error("bad row");
    return nativeElement<Handle>("text",{bindings:{text:()=>read().v}});
  });
  const stop=mountNative(host,root,()=>nativeScroll([list]),{});
  const rows=root.children[0].children[0].children;
  const [a,b]=rows;
  data.set([{id:"b",v:"first"},{id:"c",v:"middle"},{id:"a",v:"last"}]);
  assert.equal(rows[0],b);assert.equal(rows[2],a);
  assert.deepEqual(rows.map(r=>r.children[0].props.get("text")),["first","middle","last"]);
  assert.throws(()=>data.set([{id:"a",v:""},{id:"a",v:""}]),/unique/);
  assert.throws(()=>data.set([{id:"d",v:""},{id:"bad",v:""}]),/bad row/);
  assert.equal(rows.length,3);
  data.set([{id:"a",v:"kept"}]);assert.ok(b.destroyed);
  stop();assert.ok(a.destroyed);assert.equal(root.children.length,0);
});
test("bundled image paths and scroll shape are validated",()=>{
  const {host,root}=fixture();
  assert.throws(()=>mountNative(host,root,()=>nativeImage<Handle>("../secret","Image"),{}),/asset/);
  assert.throws(()=>nativeImage("recipe"," "),/Describe/);
  assert.throws(()=>nativeElement("scroll"),/content/);
  assert.equal(root.children.length,0);
});
test("lifecycle, guarded system back, links, and idempotent teardown",()=>{
  const nav=createNativeNavigation({screens:["list","details"],initial:"list",guard:from=>from.name!=="details"});
  let stopped=0,resumed=0;
  const app=startNativeApplication({navigation:nav,mount:()=>()=>{ stopped++; },onForeground:()=>resumed++,
    openURL:url=>url==="demo://details"&&nav.push("details")});
  assert.equal(app.rivunexBack(),false);
  assert.equal(app.rivunexOpenURL("demo://details\n"),false);
  assert.ok(app.rivunexOpenURL("demo://details"));
  assert.ok(app.rivunexBack());assert.equal(nav.current().name,"details");
  app.rivunexLifecycle("background");assert.equal(app.rivunexBack(),false);
  app.rivunexLifecycle("active");app.rivunexLifecycle("active");assert.equal(resumed,1);
  app.rivunexDispose();app.rivunexDispose();assert.equal(stopped,1);
  assert.equal(app.rivunexOpenURL("demo://details"),false);assert.equal(app.rivunexBack(),false);
});
