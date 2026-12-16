import {AIError,type AIProvider,type ModelRequest,type TextResult} from "./client.js";
/** A server-only adapter for an explicitly configured Chat Completions-compatible endpoint.
 * The endpoint and credentials must be trusted configuration, never request-controlled.
 */
export function chatCompletionsProvider(options:{endpoint:string;apiKey:string;fetch?:typeof fetch;maxResponseBytes?:number}):AIProvider{
  const endpoint=new URL(options.endpoint);
  if(endpoint.protocol!=="https:"||endpoint.username||endpoint.password||endpoint.hash)throw new Error("Expected trusted HTTPS model endpoint");
  if(!options.apiKey||/[\r\n]/.test(options.apiKey))throw new Error("Invalid provider credential");
  const apiKey=options.apiKey,transport=options.fetch??globalThis.fetch;
  const max=options.maxResponseBytes??1048576;
  if(!Number.isSafeInteger(max)||max<1)throw new Error("Invalid response limit");
  async function generate(request:ModelRequest):Promise<TextResult>{
    const response=await transport(endpoint,{method:"POST",redirect:"error",signal:request.signal,headers:{authorization:"Bearer "+apiKey,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({model:request.model,messages:request.messages,max_tokens:request.maxOutputTokens,stream:false})});
    if(!response.ok){await response.body?.cancel().catch(()=>{});throw new AIError("provider-error","Model endpoint rejected request");}
    const reader=response.body?.getReader();if(!reader)throw new AIError("invalid-response","Missing model response");
    let size=0,body="";const decoder=new TextDecoder("utf-8",{fatal:true});
    try{
      while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>max)throw new AIError("limit","Provider response limit exceeded");body+=decoder.decode(value,{stream:true});}
      body+=decoder.decode();
      const result=JSON.parse(body) as {choices?:{message?:{content?:unknown};finish_reason?:unknown}[];usage?:{prompt_tokens?:number;completion_tokens?:number}};
      const choice=result.choices?.[0];if(typeof choice?.message?.content!=="string")throw new AIError("invalid-response","Missing text response");
      return {text:choice.message.content,finishReason:typeof choice.finish_reason==="string"?choice.finish_reason:undefined,usage:result.usage?{inputTokens:result.usage.prompt_tokens,outputTokens:result.usage.completion_tokens}:undefined};
    }catch(error){await reader.cancel().catch(()=>{});if(error instanceof AIError)throw error;throw new AIError("invalid-response","Invalid model response");}
    finally{reader.releaseLock();}
  }
  return Object.freeze({generate});
}

export {openAIProvider,anthropicProvider,geminiProvider,localProvider,
  type CloudProviderOptions,type LocalProviderOptions} from "./providers.server.js";
export {createChatHandler,type ChatHandlerOptions} from "./handler.server.js";
