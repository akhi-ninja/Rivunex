import {mount,unmount,flushSync} from "svelte";
import App from "./svelte.svelte";
export const adapter={mount(root,rows,count){
 const instance=mount(App,{target:root,props:{initialRows:rows,initialCount:count}});
 flushSync();
 return {update(rows,count){flushSync(()=>instance.update(rows,count));},async dispose(){await unmount(instance);}};
}};
