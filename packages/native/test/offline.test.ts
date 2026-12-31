import {test,type TestContext} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {mkdtempSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createOfflineCollection,flushOffline,type SyncResponse,type NativeStore,type OfflineMutation} from "@rivunex/native/offline";

// Exercise the storage protocol against SQLite, including real close/reopen and
// independent connections. Platform-specific bridge tests live with each host.
function database(t:TestContext){
  const dir=mkdtempSync(join(tmpdir(),"rivunex-native-"));
  const connections:DatabaseSync[]=[];
  t.after(()=>{
    for(const db of connections)db.close();
    rmSync(dir,{recursive:true,force:true});
  });
  return ()=>{
    const db=new DatabaseSync(join(dir,"native.sqlite"));
    connections.push(db);
    db.exec("CREATE TABLE IF NOT EXISTS snapshots (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
    const store:NativeStore={
      read(key){
        const row=db.prepare("SELECT value FROM snapshots WHERE key=?").get(key);
        return row?String(row.value):null;
      },
      compareAndSet(key,expected,next){
        if(next!==null)assert.ok(Buffer.byteLength(next)<=262144);
        if(expected===null&&next===null)return store.read(key)===null;
        const result=expected===null?db.prepare("INSERT OR IGNORE INTO snapshots VALUES (?,?)").run(key,next)
          :next===null?db.prepare("DELETE FROM snapshots WHERE key=? AND value=?").run(key,expected)
          :db.prepare("UPDATE snapshots SET value=? WHERE key=? AND value=?").run(next,key,expected);
        return result.changes===1;
      }
    };
    return {store,close(){db.close();connections.splice(connections.indexOf(db),1);}};
  };
}

test("compact unsent edits, isolate namespaces and retain optimistic deletes across reopen",t=>{
  const open=database(t),first=open(),local=createOfflineCollection(first.store,"account1");
  for(let i=0;i<50;i++)local.put("recipe","iteration "+i);
  local.put("__proto__","");local.put("recipe","Crêpe 🥞");
  assert.equal(local.pending(),2);
  assert.equal(createOfflineCollection(first.store,"account2").pending(),0);
  first.close();
  const reopened=createOfflineCollection(open().store,"account1");
  assert.equal(reopened.get("recipe"),"Crêpe 🥞");
  assert.equal(reopened.get("__proto__"),"");
  reopened.remove("__proto__");
  assert.deepEqual(reopened.ids(),["recipe"]);
  assert.equal(reopened.get("__proto__"),null);
  assert.equal(reopened.pending(),2);
  const change=reopened.claim(0)!;
  assert.equal(change.id,"recipe");
  assert.equal(reopened.ack(change,"v1"),true);
  assert.equal(reopened.claim(0)!.value,null);
});

test("crash after sending preserves lease, replay ID and payload despite newer local deletion",t=>{
  const open=database(t),original=open(),a=createOfflineCollection(original.store,"notes");
  a.put("one","draft");
  const sent=a.claim(10)!;
  assert.equal(sent.baseRevision,null);
  original.close();
  const b=createOfflineCollection(open().store,"notes");
  b.put("one","updated");b.remove("one");
  assert.deepEqual(b.ids(),[]);
  assert.equal(b.pending(),2);
  assert.equal(b.claim(30009),null);
  const replay=b.claim(30010)!;
  assert.ok(Object.isFrozen(replay));
  assert.deepEqual(replay,{...sent,attempt:2});
  assert.equal(b.ack(sent,"stale"),false);
  assert.equal(b.ack(replay,"v1"),true);
  assert.equal(b.ack(replay,"v1"),false);
  assert.equal(b.get("one"),null);
  const deletion=b.claim(30010)!;
  assert.equal(deletion.baseRevision,"v1");
  assert.notEqual(deletion.mutationId,replay.mutationId);
  assert.equal(b.ack(deletion,null),true);
  assert.equal(b.nextAt(),null);
  assert.equal(b.pending(),0);
});

test("failed attempts back off durably to 60 seconds and cannot complete twice",t=>{
  const open=database(t);
  let now=0;
  for(const delay of [1000,2000,4000,8000,16000,32000,60000,60000]){
    const handle=open(),c=createOfflineCollection(handle.store,"retry");
    if(now===0)c.put("item","local");
    const sent=c.claim(now)!;
    assert.equal(c.fail(sent,now),true);
    assert.equal(c.fail(sent,now),false);
    assert.equal(c.ack(sent,"late"),false);
    now+=delay;
    assert.equal(c.nextAt(),now);
    assert.equal(c.claim(now-1),null);
    handle.close();
  }
});

test("conflicts block FIFO until explicit local, merged or remote resolution",t=>{
  const open=database(t),handle=open(),a=createOfflineCollection(handle.store,"tasks");
  a.put("a","initial");a.ack(a.claim(0)!,"v1");a.put("a","mine");a.put("b","later");
  const sent=a.claim(1)!;
  assert.equal(sent.baseRevision,"v1");
  assert.equal(a.conflict(sent,"theirs","v2"),true);
  handle.close();
  const c=createOfflineCollection(open().store,"tasks");
  assert.deepEqual(c.getConflict(),{mutation:sent,remoteValue:"theirs",remoteRevision:"v2"});
  assert.equal(c.nextAt(),null);
  assert.equal(c.claim(999999),null);
  assert.equal(c.ack(sent,"late"),false);
  assert.equal(c.resolve("wrong","local"),false);
  assert.equal(c.resolve(sent.mutationId,"local"),true);
  const rebased=c.claim(2)!;
  assert.deepEqual([rebased.value,rebased.baseRevision,rebased.attempt],["mine","v2",1]);
  assert.notEqual(rebased.mutationId,sent.mutationId);
  c.conflict(rebased,"theirs again","v3");
  c.resolve(rebased.mutationId,{value:"combined"});
  const merged=c.claim(3)!;
  assert.notEqual(merged.mutationId,rebased.mutationId);
  assert.deepEqual([merged.value,merged.baseRevision],["combined","v3"]);
  c.conflict(merged,"server","v4");
  assert.equal(c.resolve(merged.mutationId,"remote"),true);
  assert.equal(c.get("a"),"server");
  assert.equal(c.getConflict(),null);
  assert.equal(c.claim(4)!.id,"b");
});

test("interleaved SQLite writers retry stale changes and cannot double-claim",t=>{
  const open=database(t),{store}=open(),b=createOfflineCollection(open().store,"shared");
  let interleave:(()=>void)|undefined;
  const a=createOfflineCollection({
    read:store.read,
    compareAndSet(key,old,next){
      const run=interleave;interleave=undefined;run?.();
      return store.compareAndSet(key,old,next);
    }
  },"shared");
  interleave=()=>b.put("first","one");
  a.put("second","two");
  assert.deepEqual(b.ids(),["first","second"]);
  const winners:OfflineMutation[]=[];
  interleave=()=>{winners.push(b.claim(0)!);};
  assert.equal(a.claim(0),null);
  assert.equal(winners[0].id,"first");
  assert.equal(b.conflict(winners[0],null,"deleted"),true);
  const conflict=a.getConflict()!;
  interleave=()=>b.put("first","new");
  assert.equal(a.resolve(conflict.mutation.mutationId,"remote"),true);
  assert.equal(a.get("first"),"new");
  a.ack(a.claim(0)!,"ok");
  assert.equal(b.claim(0)!.baseRevision,"deleted");
});

test("storage failure, contention, invalid data and excess capacity leave the snapshot intact",t=>{
  const {store}=database(t)(),c=createOfflineCollection(store,"safe");
  assert.throws(()=>createOfflineCollection(store,"invalid/key"));
  assert.throws(()=>c.put("","bad"));
  assert.throws(()=>c.claim(NaN));
  assert.throws(()=>c.put("large","🥞".repeat(4096)));
  for(let i=0;i<14;i++)c.put(String(i),"x".repeat(16380));
  assert.throws(()=>c.put("overflow","x".repeat(16380)),/capacity/);
  assert.equal(c.pending(),14);
  const sent=c.claim(0)!;
  const failed=createOfflineCollection({read:store.read,compareAndSet(){throw Error("storage unavailable");}},"safe");
  assert.throws(()=>failed.ack(sent,"v1"),/unavailable/);
  assert.equal(c.claim(30000)!.mutationId,sent.mutationId);
  const busy=createOfflineCollection({read:store.read,compareAndSet(){return false;}},"safe");
  assert.throws(()=>busy.remove("0"),/contention/);
  assert.equal(c.get("0")?.length,16380);
  const corrupt=JSON.parse(store.read("rivunex.offline.safe")!);
  corrupt.queue[1].seq=corrupt.queue[0].seq;
  for(const raw of ["{","{}",'{"version":2}',JSON.stringify(corrupt)]){
    let writes=0;
    const bad=createOfflineCollection({read:()=>raw,compareAndSet(){writes++;return true;}},"safe");
    assert.throws(()=>bad.put("a","ok"),/snapshot/);
    assert.equal(writes,0);
  }
});

test("background expiry cancels transport, ignores late responses and retries with the original ID",t=>{
  const collection=createOfflineCollection(database(t)().store,"sync");
  collection.put("rice","saved");
  const results:string[]=[];
  let notify!:(response:SyncResponse)=>void;
  let current!:OfflineMutation;
  let stops=0;
  const cancel=flushOffline(collection,{send(mutation,complete) {
    current=mutation;
    notify=complete;
    return ()=>{stops++; complete({status:"accepted",revision:"expired"});};
  }},result=>results.push(result),4,()=>100);
  cancel();cancel();notify({status:"accepted",revision:"late"});
  assert.equal(stops,1);
  assert.deepEqual(results,["cancelled"]);
  assert.equal(collection.nextAt(),1100);
  flushOffline(collection,{send(mutation,complete) {
    assert.equal(mutation.mutationId,current.mutationId);
    complete({status:"accepted",revision:"r1"});
    return ()=>assert.fail();
  }},result=>results.push(result),1,()=>1100);
  assert.deepEqual(results,["cancelled","empty"]);
  assert.equal(collection.pending(),0);
});

test("bounded sync stops on conflict, retries transport errors, and drains on reconnect",t=>{
  const c=createOfflineCollection(database(t)().store,"sync");
  for(const key of ["a","b","c"]) c.put(key,key);
  const results:string[]=[];
  const done=(result:string)=>results.push(result);
  const accept={send(_m:OfflineMutation,cb:(x:SyncResponse)=>void){
    cb({status:"accepted",revision:"v1"});return ()=>{};
  }};
  flushOffline(c,accept,done,1,()=>0);
  flushOffline(c,{send(){throw Error("offline");}},done,2,()=>0);
  flushOffline(c,accept,done,2,()=>500);
  flushOffline(c,{send(m,cb){
    assert.equal(m.id,"b");
    cb({status:"conflict",revision:"v2",value:"server-b"});return ()=>{};
  }},done,2,()=>1000);
  const conflict=c.getConflict()!;
  c.resolve(conflict.mutation.mutationId,"remote");
  flushOffline(c,accept,done,2,()=>2000);
  assert.deepEqual(results,["limit","deferred","deferred","conflict","empty"]);
  assert.equal(c.get("b"),"server-b");
});
