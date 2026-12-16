import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {build} from "vite";
import {rivunex,runtimeBoundaries} from "@rivunex/vite";

const root=fileURLToPath(new URL(".",import.meta.url));
export async function buildChat(){
  const result=await build({
    root,configFile:false,envDir:false,publicDir:false,logLevel:"warn",
    plugins:[runtimeBoundaries(),rivunex()],
    build:{
      target:"es2022",write:false,
      lib:{entry:root+"main.tsx",formats:["es"]}
    }
  });
  const files=(Array.isArray(result)?result[0]:result).output;
  if(files.length!==1||files[0].type!=="chunk")throw new Error("Expected a self-contained chat bundle");
  return {script:files[0].code,style:await readFile(new URL("./style.css",import.meta.url),"utf8")};
}
