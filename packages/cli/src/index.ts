import {mkdir,writeFile,rm,readFile,lstat} from "node:fs/promises";
import {resolve,dirname,join,basename} from "node:path";
import {createRequire} from "node:module";
import {pathToFileURL} from "node:url";
import {projectFiles,templates,type Template} from "./templates.js";
export {projectFiles,templates,type Template};
export async function createProject(destination:string,template:Template="basic"):Promise<string>{
  const root=resolve(destination);
  const files=projectFiles(basename(root),template);
  // Require an existing trusted parent, and atomically reserve a new project directory.
  await mkdir(root,{recursive:false});
  try{
    for(const [relative,content] of Object.entries(files)){
      const path=join(root,relative);
      await mkdir(dirname(path),{recursive:true});
      await writeFile(path,content,{encoding:"utf8",flag:"wx"});
    }
  }catch(error){
    // The caller must control the parent and newly created directory.
    await rm(root,{recursive:true,force:true}).catch(()=>{});
    throw error;
  }
  return root;
}
export interface DoctorCheck {name:string;ok:boolean;detail:string;}
export async function doctor(directory:string=process.cwd()):Promise<readonly DoctorCheck[]>{
  const [major,minor]=process.versions.node.split(".").map(Number);
  const checks:DoctorCheck[]=[{name:"Node.js",ok:major>22||major===22&&minor>=13,detail:process.versions.node+" (requires >=22.13)"}];
  const root=resolve(directory);
  let manifest:{dependencies?:Record<string,string>;devDependencies?:Record<string,string>;scripts?:Record<string,string>};
  try{
    const raw:unknown=JSON.parse(await readFile(join(root,"package.json"),"utf8"));
    if(!raw||typeof raw!=="object"||Array.isArray(raw))throw new Error("Invalid manifest");
    manifest=raw as typeof manifest;
    for(const value of [manifest.dependencies,manifest.devDependencies,manifest.scripts])if(value!==undefined&&(!value||typeof value!=="object"||Array.isArray(value)||Object.values(value).some(v=>typeof v!=="string")))throw new Error("Invalid manifest fields");
    checks.push({name:"Project manifest",ok:true,detail:"package.json"});
  }catch{checks.push({name:"Project manifest",ok:false,detail:"Missing or invalid package.json"});return checks;}
  const dependencies={...manifest.dependencies,...manifest.devDependencies};
  const names=Object.keys(dependencies).filter(name=>name.startsWith("@rivunex/")||name==="vite"||name==="typescript").sort();
  checks.push({name:"Rivunex dependencies",ok:names.some(n=>n.startsWith("@rivunex/")),detail:names.join(", ")||"None declared"});
  const require=createRequire(pathToFileURL(join(root,"package.json")));
  for(const name of names){
    try{require.resolve(name);checks.push({name,ok:true,detail:"Resolvable"});}
    catch{
      // Type-only/import-only exports may not resolve via require. Check package directory existence
      // in Node's search locations, not by importing untrusted application code.
      let installed=false;
      if(/^@rivunex\/[a-z0-9-]+$/.test(name)||name==="vite"||name==="typescript"){
        for(const base of require.resolve.paths(name)??[]){
          try{const stat=await lstat(join(base,name,"package.json"));if(stat.isFile()){installed=true;break;}}catch{}
        }
      }
      checks.push({name,ok:installed,detail:installed?"Package manifest found (ESM entry not verified)":"Not installed or not resolvable"});
    }
  }
  checks.push({name:"Build script",ok:typeof manifest.scripts?.build==="string",detail:"npm run build"});
  return checks;
}
export const commands=["dev","build","preview","serve","typecheck"] as const;
export type ProjectCommand=typeof commands[number];
export async function projectCommand(command:ProjectCommand,directory:string):Promise<readonly string[]>{
  if(!commands.includes(command))throw new Error("Unknown project command");
  const manifest=JSON.parse(await readFile(join(resolve(directory),"package.json"),"utf8")) as {scripts?:Record<string,unknown>};
  if(typeof manifest.scripts?.[command]!=="string")throw new Error("Project does not define script: "+command);
  return ["run",command];
}
