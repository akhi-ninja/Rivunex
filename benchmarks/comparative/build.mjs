import {build} from "vite";
import {compile} from "svelte/compiler";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
const root=fileURLToPath(new URL(".",import.meta.url));
for(const name of ["rivunex","react","vue","svelte"]){
 await build({configFile:false,root,base:"./",mode:"production",resolve:{alias:{"@benchmark-adapter":resolve(root,"adapters",name+".js")}},plugins:[{
  name:"benchmark-svelte",enforce:"pre",
  transform(source,id){if(id.endsWith(".svelte")){const out=compile(source,{filename:id,generate:"client",dev:false});return {code:out.js.code,map:out.js.map};}}
 }],build:{outDir:resolve(root,"dist",name),emptyOutDir:true,target:"es2022",minify:"esbuild"}});
}
