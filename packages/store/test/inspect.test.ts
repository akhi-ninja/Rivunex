import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore, inspectStore, transaction, persistStore, persistStoreAsync } from "@rivunex/store";

const make = () => createStore(() => ({ count: 0, draft: "" }));
const select = (s: {count:number}) => ({ count: s.count });

test("inspection records only projected changes, including a single transaction commit", () => {
  const s = make();
  const log = inspectStore(s, { select });
  s.setState({ count: 0, draft: "private" });
  transaction(s, draft => {
    draft.setState({ count: 1, draft: "private" });
    draft.setState({ count: 2, draft: "private" });
  });
  assert.deepEqual(log.entries().map(e => e.values), [{count:0},{count:2}]);
  assert.deepEqual(log.entries()[1].changed, ["count"]);
  assert.ok(!JSON.stringify(log.entries()).includes("private"));
  assert.ok(Object.isFrozen(log.entries()[0].values));
  assert.ok(Object.isFrozen(log.entries()[1].changed));
});

test("inspector pause, catch-up, eviction, clear and disposal are local", () => {
  const s = make();
  const a = inspectStore(s,{select,limit:2}), b = inspectStore(s,{select});
  a.pause();
  for (const count of [1,2]) s.setState({ count, draft:"" });
  assert.equal(a.entries().length,1);
  a.resume();
  s.setState({count:3,draft:""});
  assert.deepEqual(a.entries().map(e=>e.values.count),[2,3]);
  assert.equal(b.entries().length,4);
  a.clear();
  s.reset();
  assert.deepEqual(a.entries().map(e=>e.id),[4]);
  a.dispose();
  a.resume();
  s.setState({count:5,draft:""});
  assert.deepEqual(a.entries(),[]);
  assert.throws(()=>inspectStore(s,{select,limit:0}),RangeError);
});

test("inspector tracks removed fields and isolates selector and reporter failures", () => {
  const s = make();
  let failures = 0;
  const log = inspectStore(s,{
    select(state): Record<string,number> {
      if (state.count === 1) throw Error("unavailable");
      return state.count ? {fixed:1} : {fixed:1,removed:2};
    },
    onError(){ failures++; throw Error("reporter"); }
  });
  s.setState({count:1,draft:""});
  s.setState({count:2,draft:""});
  assert.equal(failures,1);
  assert.deepEqual(log.entries()[1].changed,["removed"]);
});

test("nested selections cannot retain application objects", () => {
  const s = make();
  let failures = 0;
  // @ts-expect-error Also enforce the scalar contract for JavaScript users.
  const log = inspectStore(s,{select:state=>({state}),onError(){ failures++; }});
  assert.equal(failures,1);
  assert.deepEqual(log.entries(),[]);
});

const options = {
  key:"counter", version:2, deduplicate:true, encode:select,
  decode(value:unknown) {
    if (!value || typeof value !== "object" || !("count" in value) || typeof value.count !== "number")
      throw Error("invalid");
    return {count:value.count,draft:""};
  }
};

test("sync deduplication respects hydrated bytes, version changes and disposal", () => {
  for (const version of [1,2]) {
    const s=make(), writes:string[]=[];
    const stop=persistStore(s,{...options,storage:{
      getItem:()=>JSON.stringify({version,data:{count:3}}),
      setItem:(_,raw)=>{writes.push(raw);}
    }});
    s.setState({count:3,draft:"edit"});
    assert.equal(writes.length,version===1?1:0);
    s.setState({count:4,draft:"edit"});
    s.setState({count:4,draft:"again"});
    stop();
    s.reset();
    assert.deepEqual(JSON.parse(writes.at(-1)!),{version:2,data:{count:4}});
    assert.equal(writes.length,version===1?2:1);
  }
});

test("default writes remain unconditional", () => {
  const s=make();
  let writes=0;
  persistStore(s,{...options,deduplicate:false,storage:{getItem:()=>null,setItem(){writes++;}}});
  s.reset(); s.reset();
  assert.equal(writes,2);
});

test("invalid encoded data cannot replace a persisted record", () => {
  const s=make();
  let writes=0, errors=0;
  persistStore(s,{...options,encode:()=>undefined,onError(){errors++;},
    storage:{getItem:()=>null,setItem(){writes++;}}});
  s.reset();
  assert.equal(writes,0);
  assert.equal(errors,1);
});

test("queued duplicates retry a failed write and preserve A-B-A order",async()=>{
  const s=make(), attempts:number[]=[];
  let errors=0;
  const p=persistStoreAsync(s,{...options,onError(){errors++;},storage:{
    async getItem(){return null;},
    async setItem(_,raw){
      attempts.push(JSON.parse(raw).data.count);
      if(attempts.length===1)throw Error("busy");
    }
  }});
  await p.ready;
  for(const count of [1,1,1,2,2,1])s.setState({count,draft:""});
  await p.flush();
  assert.deepEqual(attempts,[1,1,2,1]);
  assert.equal(errors,1);
  p.dispose();
});
