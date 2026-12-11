import {createApp,h,shallowRef,nextTick} from "vue";
export const adapter={async mount(root,rows,count){
 const items=shallowRef(rows),n=shallowRef(count);
 const app=createApp({setup:()=>()=>h("section",null,[h("p",null,n.value),h("ul",null,items.value.map(row=>h("li",{key:row.id},row.label)))])});
 app.mount(root);await nextTick();
 return {async update(rows,count){items.value=rows;n.value=count;await nextTick();},dispose:()=>app.unmount()};
}};
