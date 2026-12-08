import {ActionClientError,type Contract} from "./contracts.js";
export {ActionClientError,defineContract,type Contract} from "./contracts.js";
export interface ActionCallOptions {signal?:AbortSignal;fetch?:typeof fetch;}
/** Browser entry has no imports of server handlers or Node APIs. */
export function createActionClient<I,O>(name:string,contract:Contract<I,O>){
  if(!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(name))throw new Error("Invalid action name");
  return async(input:I,options:ActionCallOptions={}):Promise<O>=>{
    const data=contract.input(input);
    const response=await (options.fetch??globalThis.fetch)("/_rivunex/actions/"+name,{method:"POST",credentials:"same-origin",redirect:"error",headers:{"content-type":"application/json",accept:"application/json"},body:JSON.stringify(data),signal:options.signal});
    if(!response.ok)throw new ActionClientError(response.status,"Action request failed");
    try{
      if(response.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")throw new Error("Invalid response media type");
      const envelope:unknown=await response.json();
      if(!envelope||typeof envelope!=="object"||!Object.hasOwn(envelope,"data"))throw new Error("Invalid envelope");
      return contract.output((envelope as {data:unknown}).data);
    }catch{throw new ActionClientError(response.status,"Invalid action response");}
  };
}
