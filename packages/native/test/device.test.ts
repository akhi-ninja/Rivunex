import {test} from "node:test";
import assert from "node:assert/strict";
import {createDeviceAPI} from "@rivunex/native/device";
test("capability detection and unsupported operations",async()=>{
 const device=createDeviceAPI({platform:"test"},()=>true);
 assert.equal(device.capabilities.clipboardRead,false);assert.equal(await device.permission("camera"),"unavailable");await assert.rejects(device.haptic(),/unavailable/);
});
test("clipboard requires policy and granted permission",async()=>{
 let value="";const host={platform:"test" as const,permission:async()=>"granted" as const,readClipboard:async()=>value,writeClipboard:async(text:string)=>{value=text;}};
 const denied=createDeviceAPI(host,()=>false);await assert.rejects(denied.writeClipboard("secret"),/denied/);assert.equal(value,"");
 const device=createDeviceAPI(host,()=>true);await device.writeClipboard("hello");assert.equal(await device.readClipboard(),"hello");await assert.rejects(device.writeClipboard("x".repeat(100001)),/Invalid/);
 const blocked=createDeviceAPI({...host,permission:async()=>"denied" as const},()=>true);await assert.rejects(blocked.readClipboard(),/not granted/);
});
test("permission prompts are explicit and haptics policy controlled",async()=>{
 let requested=0,feedback=0;const device=createDeviceAPI({platform:"test",permission:async()=>"prompt",requestPermission:async()=>{requested++;return "granted";},haptic:async()=>{feedback++;}},()=>true);
 assert.equal(await device.permission("location"),"prompt");assert.equal(requested,0);assert.equal(await device.requestPermission("location"),"granted");assert.equal(requested,1);
 await device.haptic("medium");assert.equal(feedback,1);
});
