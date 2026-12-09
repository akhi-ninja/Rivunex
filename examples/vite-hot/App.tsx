import type {HotComponent} from "@rivunex/runtime-dom/hot";
export const App:HotComponent<{}>=(_props,state)=>{
  const count=state.signal("count:v1",0);
  return <section><h1>Edit this heading without losing count</h1><button type="button" onClick={()=>count.update(n=>n+1)}>Count: {count()}</button></section>;
};
