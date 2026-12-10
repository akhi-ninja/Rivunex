import {defineTool,type JSONValue,type RegisteredTool} from "@rivunex/agents";
export const protocolVersion="2025-06-18";
export type RpcRequest={jsonrpc:"2.0";id:number;method:string;params?:Record<string,unknown>};
export type RpcNotification={jsonrpc:"2.0";method:string;params?:Record<string,unknown>};
/** Trusted transport handles framing, authentication and connection lifetime. */
export interface MCPTransport {
  request(message:RpcRequest,signal?:AbortSignal):Promise<unknown>;
  notify(message:RpcNotification,signal?:AbortSignal):Promise<void>;
  close?():Promise<void>;
}
export class MCPError extends Error{
  constructor(readonly code:"state"|"protocol"|"remote"|"limit"|"cancelled"|"transport",message:string){super(message);this.name="MCPError";}
}
function active(signal?:AbortSignal){if(signal?.aborted)throw new MCPError("cancelled","MCP request cancelled");}
function record(value:unknown):Record<string,unknown>{
  if(!value||typeof value!=="object"||Array.isArray(value))throw new MCPError("protocol","Expected object");
  return value as Record<string,unknown>;
}
function string(value:unknown):string{
  if(typeof value!=="string")throw new MCPError("protocol","Expected string");return value;
}
export interface MCPTool {readonly name:string;readonly description?:string;readonly inputSchema:Readonly<Record<string,unknown>>;}
export interface MCPClientOptions {readonly transport:MCPTransport;readonly name?:string;readonly version?:string;readonly maxPages?:number;readonly maxTools?:number;}
export function createMCPClient(options:MCPClientOptions){
  const transport=options.transport;
  const maxPages=options.maxPages??10,maxTools=options.maxTools??500;
  if(!Number.isSafeInteger(maxPages)||maxPages<1||maxPages>100||!Number.isSafeInteger(maxTools)||maxTools<1||maxTools>10000)throw new MCPError("limit","Invalid discovery limits");
  let state:"new"|"connecting"|"ready"|"closed"="new",nextId=0;
  let capabilities:Readonly<Record<string,unknown>>=Object.freeze({});
  async function rpc(method:string,params?:Record<string,unknown>,signal?:AbortSignal):Promise<Record<string,unknown>>{
    active(signal);
    if(nextId===Number.MAX_SAFE_INTEGER)throw new MCPError("limit","Request ID exhausted");
    const id=++nextId;
    let raw:unknown;
    try{raw=await transport.request({jsonrpc:"2.0",id,method,...(params===undefined?{}:{params})},signal);}
    catch{active(signal);throw new MCPError("transport","MCP transport request failed");}
    active(signal);
    const response=record(raw);
    if(response.jsonrpc!=="2.0"||response.id!==id||Object.hasOwn(response,"error")===Object.hasOwn(response,"result"))throw new MCPError("protocol","Invalid JSON-RPC response");
    if(Object.hasOwn(response,"error"))throw new MCPError("remote","MCP server returned an error");
    return record(response.result);
  }
  async function connect(signal?:AbortSignal){
    if(state!=="new")throw new MCPError("state","MCP client already initialized or closed");
    state="connecting";
    try{
      const result=await rpc("initialize",{protocolVersion,capabilities:{},clientInfo:{name:options.name??"rivunex",version:options.version??"0.0.1"}},signal);
      if(result.protocolVersion!==protocolVersion)throw new MCPError("protocol","Unsupported negotiated protocol version");
      capabilities=Object.freeze({...record(result.capabilities)});
      const info=record(result.serverInfo);const serverInfo=Object.freeze({name:string(info.name),version:string(info.version)});
      if((state as string)!=="connecting")throw new MCPError("state","MCP client closed");
      await transport.notify({jsonrpc:"2.0",method:"notifications/initialized"},signal);
      active(signal);
      if((state as string)!=="connecting")throw new MCPError("state","MCP client closed");
      state="ready";return Object.freeze({serverInfo,capabilities});
    }catch(error){state="closed";try{await transport.close?.();}catch{}active(signal);if(error instanceof MCPError)throw error;throw new MCPError("transport","MCP initialization failed");}
  }
  function ready(capability:string){if(state!=="ready")throw new MCPError("state","MCP client not ready");if(!Object.hasOwn(capabilities,capability))throw new MCPError("protocol","Server capability unavailable");}
  async function listTools(signal?:AbortSignal):Promise<readonly MCPTool[]>{
    ready("tools");const tools:MCPTool[]=[];const seen=new Set<string>(),cursors=new Set<string>();let cursor:string|undefined;
    for(let page=0;page<maxPages;page++){
      const result=await rpc("tools/list",cursor===undefined?{}:{cursor},signal);ready("tools");
      if(!Array.isArray(result.tools))throw new MCPError("protocol","Invalid tool list");
      for(const raw of result.tools){
        const item=record(raw),name=string(item.name);
        if(!name||name.length>128||seen.has(name))throw new MCPError("protocol","Invalid or duplicate tool name");
        if(tools.length>=maxTools)throw new MCPError("limit","Tool discovery limit exceeded");
        seen.add(name);tools.push(Object.freeze({name,description:item.description===undefined?undefined:string(item.description),inputSchema:Object.freeze({...record(item.inputSchema)})}));
      }
      if(result.nextCursor===undefined)return Object.freeze(tools);
      cursor=string(result.nextCursor);if(cursors.has(cursor))throw new MCPError("protocol","Repeated discovery cursor");cursors.add(cursor);
    }
    throw new MCPError("limit","Tool discovery page limit exceeded");
  }
  async function callTool(name:string,args:Record<string,JSONValue>,signal?:AbortSignal):Promise<readonly unknown[]>{
    ready("tools");
    if(typeof name!=="string"||!name||name.length>128)throw new MCPError("protocol","Invalid tool name");
    record(args);
    const result=await rpc("tools/call",{name,arguments:args},signal);ready("tools");
    if(result.isError===true)throw new MCPError("remote","MCP tool returned an error");
    if(!Array.isArray(result.content))throw new MCPError("protocol","Invalid tool content");
    return Object.freeze([...result.content]);
  }
  return Object.freeze({connect,listTools,callTool,status:()=>state,async close(){if(state==="closed")return;state="closed";await transport.close?.();}});
}
export type MCPClient=ReturnType<typeof createMCPClient>;
/** Only explicitly mapped tools may enter the agent registry. Remote schemas are informational. */
export function mcpAgentTool(client:MCPClient,options:{
  name:string;remoteName:string;description:string;
  parse:(input:unknown)=>Record<string,JSONValue>;
  authorize:(input:Record<string,JSONValue>,signal?:AbortSignal)=>boolean|Promise<boolean>;
  parseOutput:(content:readonly unknown[])=>JSONValue;
  approvalRequired?:boolean;
}):RegisteredTool{
  const {name,remoteName,description,parse,authorize,parseOutput,approvalRequired}=options;
  return defineTool({name,description,parse,approvalRequired,authorize:(input,ctx)=>authorize(input,ctx.signal),async run(input,ctx){return parseOutput(await client.callTool(remoteName,input,ctx.signal));}});
}
