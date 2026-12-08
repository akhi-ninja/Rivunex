/** Shared contract types; safe to import in browser modules as types. */
export interface Contract<I,O> { readonly input:(value:unknown)=>I; readonly output:(value:unknown)=>O; }
export function defineContract<I,O>(contract:Contract<I,O>):Contract<I,O>{return Object.freeze({...contract});}
export interface ActionEnvelope<O>{readonly data:O;}
export class ActionClientError extends Error{
  constructor(readonly status:number,message:string){super(message);this.name="ActionClientError";}
}
