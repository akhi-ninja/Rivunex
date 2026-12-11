import {defineConfig} from "vite";
import {fileURLToPath} from "node:url";
import {renderHydratable,element,text,when} from "@rivunex/runtime-server";
const fixture=renderHydratable(()=>element("section",{},[
 element("button",{attrs:{type:"button",id:"hydrated-button"}},[text("Hydrated 0")]),
 element("button",{attrs:{type:"button",id:"toggle"}},[text("Toggle")]),
 when(()=>true,element("p",{attrs:{id:"branch"}},[text("Visible")]))
]),{});
export default defineConfig({
 root:fileURLToPath(new URL(".",import.meta.url)),
 plugins:[{name:"ssr-fixture",generateBundle(){this.emitFile({type:"asset",fileName:"hydration.html",source:fixture});}}],
 build:{outDir:"dist",emptyOutDir:true}
});
