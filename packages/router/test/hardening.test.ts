import {test} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {createMatcher,createMemoryHistory,createBrowserHistory,createRouter} from "@rivunex/router";

test("normalization cannot produce a protocol-relative destination",()=>{
 const matcher=createMatcher([{name:"home",path:"/"},{name:"rest",path:"/*rest"}]);
 for(const input of ["/a/..//other.example","/a/%2e%2e//other.example"]){
  assert.throws(()=>matcher.match(input),/ambiguous/);
  assert.throws(()=>createMemoryHistory(input),/ambiguous/);
 }
 const dom=new JSDOM("",{url:"https://example.test/"});
 try{
  const history=createBrowserHistory(dom.window as unknown as Window);
  assert.throws(()=>history.push("/a/..//other.example"),/ambiguous/);
  assert.equal(history.read(),"/");
 }finally{dom.window.close();}
});
test("route definitions reject decoded dot and separator segments",()=>{
 for(const path of ["/%2e","/%2e%2e","/a/%2F","/a/%5c","/a/%00","//other.example"])
  assert.throws(()=>createMatcher([{name:"bad",path}]),/Invalid/);
});
test("wildcard href cannot emit ambiguous empty segments",()=>{
 const matcher=createMatcher([{name:"rest",path:"/*rest"},{name:"item",path:"/item/:id"}]);
 for(const value of ["/other.example","a//b","a/","a/../b","a\\b"])assert.throws(()=>matcher.href("rest",{rest:value}),/Invalid/);
 assert.equal(matcher.href("rest",{rest:""}),"/");
 assert.equal(matcher.href("rest",{rest:"a/b"}),"/a/b");
 assert.equal(matcher.href("item",{id:"a/b"}),"/item/a%2Fb");
});
test("invalid redirect leaves committed navigation unchanged",async()=>{
 const history=createMemoryHistory();
 const router=createRouter({history,routes:[{name:"home",path:"/"},{name:"bad",path:"/bad",redirect:"/a/..//other.example"}]});
 try{await assert.rejects(router.navigate("/bad"),/ambiguous/);assert.equal(history.read(),"/");assert.equal(router.state().match.name,"home");assert.equal(router.pending(),false);}
 finally{router.dispose();}
});
