import {signal} from "@rivunex/core";
import {mount} from "@rivunex/runtime-dom";
const App=()=>{
  const count=signal(0);
  return <section><h1>Rivunex counter</h1><p>Count: {count()}</p><button type="button" onClick={()=>count.update(n=>n+1)}>Increment</button></section>;
};
mount(document.querySelector("#app")!,App,{});
