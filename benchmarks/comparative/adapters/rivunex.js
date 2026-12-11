import {signal} from "@rivunex/core";
import {mount,element,text,each} from "@rivunex/runtime-dom";
export const adapter={mount(root,rows,count){
 const items=signal(rows),n=signal(count);
 const dispose=mount(root,()=>element("section",{},[
  element("p",{},[text(()=>n())]),
  element("ul",{},[each(items,row=>row.id,row=>element("li",{},[text(()=>row().label)]))])
 ]),{});
 return {update(rows,count){items.set(rows);n.set(count);},dispose};
}};
