import { effect, onDispose, type ComponentOwner } from "@rivunex/core";

/** Host operations, not a virtual DOM tree. Nodes and containers are platform-defined. */
export interface HostRenderer<N,C> {
  createElement(tag:string): N;
  createText(value:string): N;
  setText(node:N,value:string): void;
  setProperty(node:N,name:string,value:unknown): void;
  insert(parent:C,node:N,before?:N): void;
  remove(parent:C,node:N): void;
  listen(node:N,event:string,handler:(event:unknown)=>void): () => void;
}
/** Mount a single text node and update only its value. Owner controls lifetime. */
export function mountText<N,C>(host:HostRenderer<N,C>,parent:C,read:()=>string,owner:ComponentOwner,before?:N): N {
  return owner.run(() => {
    const node=host.createText("");
    host.insert(parent,node,before);
    try {
      const stop=effect(()=>{host.setText(node,read());});
      onDispose(()=>{try{stop();}finally{host.remove(parent,node);}});
    } catch(error) {
      host.remove(parent,node);
      throw error;
    }
    return node;
  });
}
export function bindProperty<N,C>(host:HostRenderer<N,C>,node:N,name:string,read:()=>unknown,owner:ComponentOwner):()=>void {
  return owner.run(()=>effect(()=>{host.setProperty(node,name,read());}));
}
export function bindEvent<N,C>(host:HostRenderer<N,C>,node:N,event:string,handler:(event:unknown)=>void,owner:ComponentOwner):()=>void {
  return owner.run(()=>{
    const stop=host.listen(node,event,handler);
    let active=true;
    const dispose=()=>{if(active){active=false;stop();}};
    onDispose(dispose);
    return dispose;
  });
}
