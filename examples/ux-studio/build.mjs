import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {build} from "vite";
import {runtimeBoundaries} from "@rivunex/vite";
const root=fileURLToPath(new URL(".",import.meta.url));
export async function buildStudio(){
  const result=await build({root,configFile:false,envDir:false,publicDir:false,logLevel:"warn",
    plugins:[runtimeBoundaries()],build:{target:"es2022",write:false,lib:{entry:root+"main.ts",formats:["es"]}}});
  const files=(Array.isArray(result)?result[0]:result).output;
  if(files.length!==1||files[0].type!=="chunk")throw Error("Expected self-contained UX Studio bundle");
  return {script:files[0].code,style:await readFile(new URL("style.css",import.meta.url),"utf8")};
}
