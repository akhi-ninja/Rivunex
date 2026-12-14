import {defineConfig} from "vite";
import {fileURLToPath} from "node:url";
import {renderToStream,element,text,when} from "@rivunex/runtime-server";
import {renderDocumentStream} from "@rivunex/seo";
const fixture=await new Response(renderDocumentStream({
 title:"Streamed fixture",canonical:"https://example.org/fixture"
},()=>renderToStream(()=>element("section",{},[
 element("button",{attrs:{type:"button",id:"hydrated-button"}},[text("Hydrated 0")]),
 element("button",{attrs:{type:"button",id:"toggle"}},[text("Toggle")]),
 when(()=>true,element("p",{attrs:{id:"branch"}},[text("Visible")]))
]),{},{hydratable:true}))).text();
export default defineConfig({
 root:fileURLToPath(new URL(".",import.meta.url)),
 plugins:[{name:"ssr-fixture",generateBundle(){this.emitFile({type:"asset",fileName:"hydration.html",source:fixture});}}],
 build:{outDir:"dist",emptyOutDir:true}
});
