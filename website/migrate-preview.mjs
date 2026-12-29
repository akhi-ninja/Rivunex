import {createHash} from "node:crypto";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
import {build} from "vite";
import {rivunex} from "@rivunex/vite";
import {examples} from "../tools/migrate/src/examples.mjs";
import {migrate} from "../tools/migrate/src/workflow.mjs";

// Only repository-owned examples are compiled here. Nothing returned by an API
// or entered by a visitor can be compiled or executed in the browser.
export async function buildMigrationPreview(){
  const root=fileURLToPath(new URL("../",import.meta.url));
  const dir=await mkdtemp(join(root,".migration-preview-"));
  try{
    const imports=[],entries=[];
    for(const [id,sample] of Object.entries(examples)){
      const result=await migrate(sample);
      if(result.status!=="candidate")continue;
      const name="Candidate"+entries.length;
      await writeFile(join(dir,name+".tsx"),result.code);
      imports.push("import "+name+" from './"+name+".tsx';");
      entries.push(JSON.stringify(id)+":{component:"+name+",digest:"+JSON.stringify(createHash("sha256").update(result.code).digest("hex"))+"}");
    }
    const entry=join(dir,"entry.ts");
    await writeFile(entry,[
      'import { mount } from "@rivunex/runtime-dom";',...imports,
      "const candidates={"+entries.join(",")+"};",
      "export function mountCandidate(id,digest,host){const c=Object.hasOwn(candidates,id)&&candidates[id];if(!c||c.digest!==digest) return null;return mount(host,c.component,{});}"
    ].join("\n"));
    const result=await build({root,configFile:false,publicDir:false,plugins:[rivunex()],logLevel:"warn",build:{write:false,lib:{entry,name:"RivunexMigrationPreview",formats:["iife"]},minify:true}});
    const chunks=(Array.isArray(result)?result:[result]).flatMap(r=>r.output);
    if(chunks.length!==1||chunks[0].type!=="chunk")throw Error("Expected a single local migration preview script");
    return chunks[0].code;
  }finally{await rm(dir,{recursive:true,force:true});}
}
