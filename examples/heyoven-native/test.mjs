import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {extractRecipe} from "./live.mjs";

const script = readFileSync(new URL("./dist/assets/heyoven.js",import.meta.url),"utf8");

// Protocol integration harness. iOS and Android run the same bundle in their SDK tests.
function launch(data=new Map()) {
  const views = new Map([[0,{children:[]}]]);
  let handle = 0;
  const alerts = [];
  const host = {
    platform:"test",protocolVersion:1,
    create(kind){views.set(++handle,{kind,children:[],events:new Map()});return handle;},
    set(h,k,v){views.get(h)[k]=v;},
    insert(p,c,before) {
      const parent=views.get(p);
      if(parent.kind==="scroll") {
        assert.equal(parent.children.length,0);
        assert.equal(views.get(c).kind,"view");
      }
      const index = before==null?parent.children.length:parent.children.indexOf(before);
      assert.ok(index>=0);
      parent.children.splice(index,0,c);
    },
    remove(p,c){
      const list=views.get(p).children;
      assert.ok(list.includes(c));
      list.splice(list.indexOf(c),1);
    },
    destroy(h){
      const target=views.get(h);
      assert.equal(target.children.length,0);
      assert.equal(target.events.size,0);
      views.delete(h);
    },
    listen(h,k,fn){
      const events=views.get(h).events;
      events.set(k,fn);
      return ()=>events.delete(k);
    }
  };
  const context={rivunexHost:host,rivunexRoot:0,rivunexStore:{
    read(key){return data.get(key)??null;},
    compareAndSet(key,old,value){
      if((data.get(key)??null)!==old)return false;
      data.set(key,value);return true;
    }
  },rivunexDevice:{haptic(){},alert(title,message){alerts.push({title,message});}}};
  runInNewContext(script,context,{timeout:2000});
  const get = id => {
    const matches=[...views.values()].filter(v=>v.testID===id);
    assert.equal(matches.length,1,id);
    return matches[0];
  };
  return {get,alerts,context,
    press(id){get(id).events.get("press")({type:"press"});},
    change(text){get("search").events.get("change")({type:"change",value:text});},
    close(){
      context.rivunexDispose();context.rivunexDispose();
      assert.equal(views.size,1);assert.equal(views.get(0).children.length,0);
    }};
}

test("compiled pilot searches ingredients, handles empty results, steps and OS back",()=>{
  const app=launch();
  assert.equal(app.get("recipe-title").text,"Tamil Lemon Rice");
  app.press("browse");app.change("nonexistent");
  assert.match(app.get("results").text,/No recipes/);
  app.change("TORTILLAS");assert.equal(app.get("results").text,"1 recipe");
  app.press("open-black-bean-tacos");app.press("start");
  assert.equal(app.get("position").text,"Step 1 of 5");
  app.press("next");app.press("previous");
  assert.equal(app.get("position").text,"Step 1 of 5");
  assert.equal(app.context.rivunexBack(),true);
  assert.equal(app.context.rivunexBack(),false);
  assert.equal(app.get("recipe-title").text,"Black Bean Tacos");
  app.press("start");
  for (let i=0;i<5;i++) app.press("next");
  assert.equal(app.alerts[0].message,"Black Bean Tacos");
  app.close();
});

test("saved recipes survive restart, foreground refresh and removal",()=>{
  const data=new Map();
  const first=launch(data);
  first.press("save");
  first.close();
  const second=launch(data);
  assert.equal(second.get("save").text,"Remove saved");
  second.press("browse");second.press("filter");
  assert.equal(second.get("results").text,"1 recipe");
  second.press("open-tamil-lemon-rice");
  second.context.rivunexLifecycle("background");
  const other=launch(data);
  other.press("save");other.close();
  second.context.rivunexLifecycle("active");
  assert.equal(second.get("save").text,"Save offline");
  second.close();
});
test("invalid SQLite payload leaves readable recipes and does not overwrite notes",()=>{
  const data=new Map([["rivunex.offline.heyoven-pilot","invalid"]]);
  const app=launch(data);
  assert.match(app.get("status").text,/unavailable/);
  app.press("save");assert.equal(app.alerts.length,1);
  assert.equal([...data.values()][0],"invalid");
  app.close();
});
test("only known links can open recipes",()=>{
  const app=launch();
  const open=app.context.rivunexOpenURL;
  const target="rivunexpilot://recipe/mushroom-yaki-udon";
  for(const invalid of ["https://example.org",target+"?admin=1",target+"\n",target+"/../x"])assert.equal(open(invalid),false);
  assert.ok(open(target));assert.equal(app.get("recipe-title").text,"Mushroom Yaki Udon");
  assert.equal(app.context.rivunexCurrentURL(),target);
  app.close();assert.equal(open(target),false);
});
test("schema import refuses unknown slugs, unrelated data and malformed lists",()=>{
  assert.throws(()=>extractRecipe("","other"),/Unknown/);
  assert.throws(()=>extractRecipe("<script>throw Error()</script>","tamil-lemon-rice"),/Missing/);
  const recipe={"@type":"Recipe",url:"https://www.heyoven.com/recipes/tamil-lemon-rice",
    name:"Rice",totalTime:"PT5M",recipeYield:"1",recipeIngredient:[],recipeInstructions:[]};
  assert.throws(()=>extractRecipe('<script type="application/ld+json">'+JSON.stringify(recipe)+'</script>',"tamil-lemon-rice"),/list/);
});
