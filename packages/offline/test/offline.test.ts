import {test} from "node:test";
import assert from "node:assert/strict";
import {createOfflineQueue,memoryStorage,type SendResult} from "@rivunex/offline";
const applied=async():Promise<SendResult>=>({status:"applied"});
test("persisted FIFO queue survives recreation and drains in order",async()=>{
 const storage=memoryStorage(),first=await createOfflineQueue({storage,key:"orders",send:applied});
 const payload={count:1};await first.enqueue({id:"one",operation:"add",payload});payload.count=2;
 await first.enqueue({id:"two",operation:"add",payload:{count:2}});first.dispose();
 const seen:string[]=[];const queue=await createOfflineQueue({storage,key:"orders",send:async m=>{seen.push(m.id);return {status:"applied"};}});
 assert.deepEqual(queue.items()[0].payload,{count:1});assert.equal(await queue.sync(),"idle");assert.deepEqual(seen,["one","two"]);assert.equal(queue.items().length,0);
});
test("offline connectivity prevents sends",async()=>{
 let online=false,calls=0;const queue=await createOfflineQueue({storage:memoryStorage(),key:"q",online:()=>online,send:async()=>{calls++;return {status:"applied"};}});
 await queue.enqueue({id:"one",operation:"add",payload:null});assert.equal(await queue.sync(),"offline");assert.equal(calls,0);online=true;await queue.sync();assert.equal(calls,1);
});
test("retry limits and explicit recovery retain stable IDs",async()=>{
 let calls=0;const queue=await createOfflineQueue({storage:memoryStorage(),key:"q",maxAttempts:1,send:async()=>{calls++;return {status:"retry"};}});
 await queue.enqueue({id:"one",operation:"add",payload:null});assert.equal(await queue.sync(),"retry");await queue.sync();assert.equal(calls,1);
 await queue.resolveHead("one","retry");await queue.sync();assert.equal(calls,2);assert.equal(queue.items()[0].id,"one");
});
test("conflicts stop FIFO and require explicit resolution",async()=>{
 const seen:string[]=[];const queue=await createOfflineQueue({storage:memoryStorage(),key:"q",send:async m=>{seen.push(m.id);return {status:m.id==="one"?"conflict":"applied"};}});
 await queue.enqueue({id:"one",operation:"add",payload:null});await queue.enqueue({id:"two",operation:"add",payload:null});assert.equal(await queue.sync(),"conflict");assert.deepEqual(seen,["one"]);await queue.sync();assert.deepEqual(seen,["one"]);
 await assert.rejects(queue.resolveHead("two","discard"),/head/);await queue.resolveHead("one","retry",{id:"three",operation:"add",payload:3});await queue.sync();assert.deepEqual(seen,["one","three","two"]);
});
test("failed persistence never publishes uncommitted queue changes",async()=>{
 const storage=memoryStorage(),queue=await createOfflineQueue({storage:{...storage,async setItem(){throw Error("disk");}},key:"q",send:applied});
 await assert.rejects(queue.enqueue({id:"one",operation:"add",payload:null}),/disk/);assert.equal(queue.items().length,0);
});
test("concurrent enqueue and sync are serialized",async()=>{
 const seen:string[]=[];const queue=await createOfflineQueue({storage:memoryStorage(),key:"q",send:async m=>{seen.push(m.id);return {status:"applied"};}});
 await Promise.all([queue.enqueue({id:"one",operation:"add",payload:null}),queue.enqueue({id:"two",operation:"add",payload:null}),queue.sync(),queue.sync()]);assert.deepEqual(seen,["one","two"]);
});
test("cancellation retains uncertain delivery for idempotent retry",async()=>{
 const controller=new AbortController();const queue=await createOfflineQueue({storage:memoryStorage(),key:"q",send:async()=>{controller.abort();return {status:"applied"};}});
 await queue.enqueue({id:"one",operation:"add",payload:null});assert.equal(await queue.sync(controller.signal),"idle");assert.equal(queue.items()[0].id,"one");
});
test("invalid persisted data, duplicate IDs and queue bounds fail closed",async()=>{
 const storage=memoryStorage();await storage.setItem("bad",'{"version":2,"items":[]}');await assert.rejects(createOfflineQueue({storage,key:"bad",send:applied}),/envelope/);
 const queue=await createOfflineQueue({storage,key:"q",maxEntries:1,send:applied});await queue.enqueue({id:"one",operation:"add",payload:null});await assert.rejects(queue.enqueue({id:"one",operation:"add",payload:null}),/Duplicate/);await assert.rejects(queue.enqueue({id:"two",operation:"add",payload:null}),/capacity/);
});
