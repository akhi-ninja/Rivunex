import {test} from "node:test";
import assert from "node:assert/strict";
import {createMCPClient,mcpAgentTool,protocolVersion,type MCPTransport,type RpcRequest} from "@rivunex/mcp";
import {createAgent,type Planner} from "@rivunex/agents";
import {boundaryViolation} from "@rivunex/vite";
const init={protocolVersion,capabilities:{tools:{}},serverInfo:{name:"test",version:"1"}};
function transport(handler:(r:RpcRequest)=>unknown=()=>({}),events:string[]=[]):MCPTransport{
 return {async request(r){events.push(r.method);return {jsonrpc:"2.0",id:r.id,result:r.method==="initialize"?init:handler(r)};},async notify(r){events.push(r.method);}};
}
test("initialize and capability negotiation precede tool discovery",async()=>{
 const events:string[]=[];const client=createMCPClient({transport:transport(()=>({tools:[{name:"lookup",inputSchema:{type:"object"}}]}),events)});
 await assert.rejects(client.listTools(),/not ready/);await client.connect();assert.equal((await client.listTools())[0].name,"lookup");
 assert.deepEqual(events,["initialize","notifications/initialized","tools/list"]);await client.close();await assert.rejects(client.listTools(),/not ready/);
});
test("reject unsupported protocol and mismatched response ID",async()=>{
 const base=transport();const invalid=createMCPClient({transport:{...base,async request(r){return {jsonrpc:"2.0",id:r.id,result:{...init,protocolVersion:"unknown"}};}}});
 await assert.rejects(invalid.connect(),/Unsupported/);assert.equal(invalid.status(),"closed");
 const mismatch=createMCPClient({transport:{...base,async request(r){return {jsonrpc:"2.0",id:r.id+1,result:init};}}});
 await assert.rejects(mismatch.connect(),/Invalid JSON-RPC/);
});
test("discovery pagination is bounded and rejects repeated cursors",async()=>{
 const client=createMCPClient({transport:transport(r=>r.params?.cursor?{tools:[{name:"b",inputSchema:{}}]}:{tools:[{name:"a",inputSchema:{}}],nextCursor:"next"})});
 await client.connect();assert.deepEqual((await client.listTools()).map(t=>t.name),["a","b"]);
 const limited=createMCPClient({transport:transport(()=>({tools:[],nextCursor:"same"})),maxPages:2});await limited.connect();await assert.rejects(limited.listTools(),/Repeated/);
});
test("tool invocation rejects remote errors and malformed content",async()=>{
 const client=createMCPClient({transport:transport(r=>r.params?.name==="bad"?{isError:true,content:[]}:{content:[{type:"text",text:"ok"}]})});
 await client.connect();assert.deepEqual(await client.callTool("good",{}),[{type:"text",text:"ok"}]);await assert.rejects(client.callTool("bad",{}),/tool returned an error/);
});
test("agent adapter preserves mandatory authorization and default approval",async()=>{
 let calls=0;const client=createMCPClient({transport:transport(()=>{calls++;return {content:[{type:"text",text:"ok"}]};})});await client.connect();
 const tool=mcpAgentTool(client,{name:"lookup",remoteName:"remote_lookup",description:"Lookup",parse:()=>({id:1}),authorize:()=>true,parseOutput:()=> "ok"});
 const plan:Planner=async c=>({decision:c.observations.length?{type:"final",text:String(c.observations[0].output)}:{type:"tool",name:"lookup",input:{}}});
 await assert.rejects(createAgent({tools:[tool],plan}).run("lookup"),/approval denied/);assert.equal(calls,0);
 assert.equal((await createAgent({tools:[tool],plan,approve:()=>true}).run("lookup")).text,"ok");assert.equal(calls,1);
});
test("aborted call does not reach transport",async()=>{
 const events:string[]=[];const client=createMCPClient({transport:transport(()=>({content:[]}),events)});await client.connect();const controller=new AbortController();controller.abort();
 await assert.rejects(client.callTool("x",{},controller.signal),/cancelled/);assert.equal(events.includes("tools/call"),false);
});
test("MCP package is server-only in opt-in Vite policy",()=>{
 assert.ok(boundaryViolation("@rivunex/mcp",false));assert.ok(boundaryViolation("/repo/packages/mcp/dist/index.js",false));assert.equal(boundaryViolation("@rivunex/mcp",true),undefined);
});
