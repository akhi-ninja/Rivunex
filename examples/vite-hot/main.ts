import {mountHot,replaceHotRoot} from "@rivunex/runtime-dom/hot";
import {App} from "./App.tsx";
const root=mountHot(document.querySelector("#app")!,App,{},import.meta.hot?.data);
if(import.meta.hot){
  import.meta.hot.accept("./App.tsx",module=>replaceHotRoot(import.meta.hot!,root,module));
  import.meta.hot.dispose(()=>root.dispose());
}
