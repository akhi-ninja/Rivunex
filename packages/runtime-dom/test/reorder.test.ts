import {test} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {signal} from "@rivunex/core";
import {each,element,fragment,mount,text} from "@rivunex/runtime-dom";

function fixture(initial:number[]){
  const parent=new JSDOM("<main></main>").window.document.querySelector("main")!;
  const items=signal(initial);
  const stop=mount(parent,()=>each(items,n=>n,(item,index)=>{
    if(item()===-1)throw Error("row failed");
    return fragment([element("label",{},[text(()=>index()+":"+item()),element("input")]),text("|")]);
  }),{});
  const observer=new parent.ownerDocument.defaultView!.MutationObserver(()=>{});
  observer.observe(parent,{childList:true});
  const moved=()=>observer.takeRecords().flatMap(record=>Array.from(record.removedNodes))
    .filter(node=>node.nodeName==="LABEL").length;
  return {parent,items,moved,stop};
}

test("rotating the last row to the front moves only that range and preserves focus",()=>{
  const {parent,items,moved,stop}=fixture(Array.from({length:100},(_,i)=>i));
  const field=parent.querySelectorAll("input")[99];
  field.value="Rivunex";field.focus();field.setSelectionRange(1,5,"backward");
  items.set([99,...items().slice(0,-1)]);
  assert.equal(moved(),1);
  assert.equal(parent.querySelector("input"),field);
  assert.equal(parent.ownerDocument.activeElement,field);
  assert.deepEqual([field.selectionStart,field.selectionEnd,field.selectionDirection],[1,5,"backward"]);
  stop();
});

test("inserting rows at the front and middle never detaches existing rows",()=>{
  const {items,parent,moved,stop}=fixture([1,3,5]);
  items.set([0,1,2,3,4,5,6]);
  assert.equal(moved(),0);
  assert.equal(parent.textContent,"0:0|1:1|2:2|3:3|4:4|5:5|6:6|");
  items.set([...items()]);assert.equal(moved(),0);
  stop();
});

test("failed new rows roll back earlier additions and preserve old rows",()=>{
  const {items,parent,stop}=fixture([1,2]);
  const first=parent.querySelector("label");
  assert.throws(()=>items.set([3,-1,2]),/row failed/);
  assert.equal(parent.querySelector("label"),first);
  assert.equal(parent.textContent,"0:1|1:2|");
  items.set([2,1]);assert.equal(parent.textContent,"0:2|1:1|");stop();
});

test("all five-row permutations use the minimum number of retained range moves",()=>{
  function* orders(keys:number[]):Generator<number[]>{
    if(!keys.length){yield [];return;}
    for(const key of keys)for(const rest of orders(keys.filter(n=>n!==key)))yield [key,...rest];
  }
  const {items,parent,moved,stop}=fixture([0,1,2,3,4]);
  for(const order of orders(items())){
    // Independent quadratic reference for the longest ordered subsequence.
    const old=items(), lengths:number[]=[];
    for(const [i,key] of order.entries()){
      lengths[i]=1;
      for(let j=0;j<i;j++)if(old.indexOf(order[j])<old.indexOf(key))lengths[i]=Math.max(lengths[i],1+lengths[j]);
    }
    items.set(order);
    assert.equal(moved(),order.length-Math.max(...lengths));
    assert.equal(parent.textContent,order.map((key,i)=>i+":"+key+"|").join(""));
  }
  stop();assert.equal(parent.childNodes.length,0);
});

test("same-order refresh validates all keys before changing any existing row",()=>{
  const parent=new JSDOM("<main></main>").window.document.querySelector("main")!;
  const items=signal([{id:NaN,value:"A"},{id:2,value:"B"}]);
  let keyReads=0;
  const stop=mount(parent,()=>each(items,row=>{keyReads++;return row.id;},
    (row,i)=>element("p",{},[text(()=>i()+row().value)])),{});
  const original=parent.querySelectorAll("p");
  items.set([{id:NaN,value:"C"},{id:2,value:"D"}]);
  assert.equal(keyReads,4);
  assert.equal(parent.textContent,"0C1D");
  assert.throws(()=>items.set([{id:NaN,value:"partial"},{id:NaN,value:"duplicate"}]),/Duplicate/);
  assert.equal(parent.textContent,"0C1D");
  items.set([{id:2,value:"E"},{id:NaN,value:"F"}]);
  assert.equal(parent.firstElementChild,original[1]);
  assert.equal(parent.lastElementChild,original[0]);
  assert.equal(parent.textContent,"0E1F");
  stop();
});
