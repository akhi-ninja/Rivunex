import {mkdir,mkdtemp,writeFile,rename,rm,lstat,rmdir} from "node:fs/promises";
import {dirname,basename,resolve,join} from "node:path";
import type {StaticResult} from "./index.js";
/** Write into a new directory only. Stage on the same filesystem; never overwrite a deployment. */
export async function writeStaticSite(result:StaticResult,destination:string):Promise<void>{
  const output=resolve(destination),parent=dirname(output);
  if(output===parent)throw new Error("Invalid output directory");
  await mkdir(parent,{recursive:true});
  try{await lstat(output);throw new Error("Output directory already exists");}
  catch(error){if((error as NodeJS.ErrnoException).code!=="ENOENT")throw error;}
  const stage=await mkdtemp(join(parent,"."+basename(output)+"-"));
  try{
    const seen=new Set<string>();
    for(const file of result.files){
      const parts=file.path.split("/");
      if(parts.some(part=>! /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(part)||part.endsWith(".")||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)))throw new Error("Invalid output file path");
      const key=file.path.toLowerCase();if(seen.has(key))throw new Error("Duplicate output file");seen.add(key);
      const target=join(stage,...parts);
      await mkdir(dirname(target),{recursive:true});
      await writeFile(target,file.content,{encoding:"utf8",flag:"wx"});
    }
    // Reserve the destination without replacing an existing directory, even if empty.
    await mkdir(output);
    try{
      // Rename onto our own empty reservation. The caller must control the parent directory.
      await rename(stage,output);
    }catch(error){await rmdir(output).catch(()=>{});throw error;}
  }finally{await rm(stage,{recursive:true,force:true});}
}
