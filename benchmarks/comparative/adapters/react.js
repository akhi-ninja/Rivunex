import {createElement as h} from "react";
import {createRoot} from "react-dom/client";
import {flushSync} from "react-dom";
function App({rows,count}){return h("section",null,h("p",null,count),h("ul",null,rows.map(row=>h("li",{key:row.id},row.label))));}
export const adapter={mount(root,rows,count){
 const app=createRoot(root);
 const update=(rows,count)=>flushSync(()=>app.render(h(App,{rows,count})));
 update(rows,count);
 return {update,dispose:()=>app.unmount()};
}};
