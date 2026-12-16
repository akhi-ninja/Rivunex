import type {AIProvider,ModelRequest} from "@rivunex/ai";

// Deterministic examples let readers try streaming without a network request or a key.
function answer(request:ModelRequest){
  const questions=request.messages.filter(m=>m.role==="user");
  const question=questions.at(-1)!.content;
  const examples=/example|show me|code/i.test(question);
  const topic=questions.map(m=>m.content).reverse().find(s=>/signal|store|stream/i.test(s))??"";
  if(/signal/i.test(topic))return examples
    ?"const count = signal(0);\ncount.update(n => n + 1);\n\nRead count() in a component to display its current value."
    :"A signal stores a value and tracks where it is read. Change the value and Rivunex updates the parts of the page that depend on it. Try asking for a code example.";
  if(/store/i.test(topic))return examples
    ?"const cart = createStore(() => ({ items: 0 }));\ncart.setState(s => ({ items: s.items + 1 }));"
    :"A store shares application state. For example, a shopping cart and its total can subscribe to the same store. Create one store per request when rendering on a server.";
  if(/stream/i.test(topic))return examples
    ?'const chat = createChat({ endpoint: "/api/chat" });\nawait chat.send("Explain signals");\n\nRead chat.response() in your view as the reply arrives.'
    :"Streaming sends a reply in small pieces. Rivunex adds each piece to a signal, so you can read the answer while it arrives. Press Stop during a reply to cancel it.";
  return "This demo uses sample replies. Ask about signals, stores or streaming, then ask for an example. To use a language model, run the server example with a provider configured.";
}

export const demoProvider:AIProvider={
  async generate(request){return {text:answer(request)};},
  async *stream(request){
    for(const text of answer(request).match(/\S+\s*/g)??[]){
      if(request.signal?.aborted)return;
      await new Promise(resolve=>setTimeout(resolve,45));
      yield {type:"delta",text};
    }
    yield {type:"finish",finishReason:"stop"};
  }
};
