import {build} from "vite";
import {mkdir,copyFile,writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL(".",import.meta.url));
const dist=new URL("./dist/",import.meta.url);
await mkdir(dist,{recursive:true});
for(const server of [false,true]){
  const name=server?"server":"client";
  await build({root,configFile:false,ssr:{noExternal:true},build:{
    ssr:server, target:server?"node22":"es2022",minify:true,
    outDir:server?"dist/api":"dist/public",
    rollupOptions:{input:root+name+".mjs",output:{format:"es",entryFileNames:server?"schedule.js":"client.js"}}
  }});
}
await copyFile(new URL("./style.css",import.meta.url),new URL("public/style.css",dist));
await writeFile(new URL("package.json",dist),JSON.stringify({name:"rivunex-summit",private:true,type:"module",engines:{node:"22.x"}}));
await writeFile(new URL("vercel.json",dist),JSON.stringify({framework:null,outputDirectory:"public",rewrites:[{source:"/",destination:"/api/schedule"}]}));
