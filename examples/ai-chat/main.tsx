import {AIError,createAI,createChat} from "@rivunex/ai";
import {effect,onDispose,onMount,signal} from "@rivunex/core";
import {each,mount} from "@rivunex/runtime-dom";
import {demoProvider} from "./demo.ts";

function Chat({embedded,provider}:{embedded:boolean;provider:string}){
  // Reserve room for the server's system message within its 32,768 character cap.
  const maxInputChars=32_000;
  const chat=embedded
    ?createChat({client:createAI({model:"demo",provider:demoProvider}),maxInputChars})
    :createChat({endpoint:"/api/chat",maxInputChars});
  onDispose(chat.dispose);
  const draft=signal("");
  const feedback=signal("");
  const input={current:null as HTMLInputElement|null};
  const list={current:null as HTMLOListElement|null};
  let follow=true;
  onMount(()=>{
    const node=list.current!;
    const onScroll=()=>{follow=node.scrollHeight-node.scrollTop-node.clientHeight<24;};
    node.addEventListener("scroll",onScroll);
    const stop=effect(()=>{
      chat.messages();
      queueMicrotask(()=>{if(follow&&node.isConnected)node.scrollTop=node.scrollHeight;});
    });
    return ()=>{stop();node.removeEventListener("scroll",onScroll);};
  });
  const pending=()=>chat.status()==="running";
  const summary=()=>{
    if(feedback())return feedback();
    const tokens=chat.usage()?.outputTokens;
    if(pending())return "Receiving reply…";
    if(chat.status()==="cancelled")return "Stopped";
    if(chat.status()==="error")return "Request failed. Check your server and try again.";
    if(chat.status()==="complete")return tokens===undefined?"Reply complete":tokens+" output tokens";
    return "Ready";
  };
  function send(value:string){
    if(!value.trim()||pending())return;
    follow=true;
    draft.set("");
    input.current?.focus();
    feedback.set("");
    void chat.send(value.trim()).catch(error=>{
      draft.set(value);
      feedback.set(error instanceof AIError&&error.code==="limit"
        ?"Message too long. Shorten it and send again.":"Could not start a reply.");
    });
  }
  function submit(event:SubmitEvent){
    event.preventDefault();
    send(draft());
  }
  function clear(){
    chat.clear();
    feedback.set("");
    draft.set("");
    input.current?.focus();
  }
  function Transcript(){
    return each(
      ()=>chat.messages().map((m,id)=>({...m,id})),
      item=>item.id,
      row=><li data-speaker={row().role}>
        <strong>{row().role==="user"?"You":"Rivunex"}</strong>
        <div>{row().content}</div>
      </li>
    );
  }
  return <section class="rv-chat" aria-label="Rivunex chat">
    <div class="rv-chat-head">
      <span class="rv-chat-mark" aria-hidden="true"><i/><i/><i/><i/><i/></span>
      <strong>Rivunex chat</strong>
      <button type="button" onClick={clear}>Clear</button>
    </div>
    <div class="rv-chat-note">{provider==="demo"
      ?embedded?"Sample replies · Runs in this browser":"Sample replies · Local server"
      :"Connected provider · "+provider}</div>
    <div class="rv-chat-prompts" hidden={chat.messages().length>0}>
      <button type="button" onClick={()=>send("How do signals work?")}>Explain signals</button>
      <button type="button" onClick={()=>send("What is streaming?")}>Try streaming</button>
      <button type="button" onClick={()=>send("When do I use a store?")}>Explore stores</button>
    </div>
    <ol ref={list} tabIndex={0} aria-label="Conversation" aria-busy={pending()?"true":"false"}><Transcript/></ol>
    <form onSubmit={submit}>
      <input ref={input} value={draft()} aria-label="Your message" placeholder="Ask a question…"
        onInput={event=>{feedback.set("");draft.set((event.currentTarget as HTMLInputElement).value);}}/>
      <button type="submit" disabled={!draft().trim()||pending()} hidden={pending()}>Send</button>
      <button type="button" onClick={chat.cancel} hidden={!pending()}>Stop</button>
    </form>
    <div class="rv-chat-status" role="status">{summary()}</div>
  </section>;
}

const host=document.querySelector<HTMLElement>("#rivunex-chat");
if(host){
  host.replaceChildren();
  mount(host,Chat,{embedded:host.dataset.mode==="embedded",provider:host.dataset.provider??"demo"});
}
