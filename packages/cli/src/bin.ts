#!/usr/bin/env node
import {spawn} from "node:child_process";
import {createProject,doctor,commands,projectCommand,templates,type Template,type ProjectCommand} from "./index.js";
const help=`Rivunex CLI (experimental)
  rivunex create <name> [--template basic|ssg|ssr|fullstack]
  rivunex dev | build | preview | serve | typecheck
  rivunex doctor
  rivunex --help
Packages are private development workspaces; no automatic dependency installation.`;
async function main(args:string[]):Promise<number>{
  const [command,...rest]=args;
  if(!command||command==="--help"||command==="help"){console.log(help);return 0;}
  if(command==="create"){
    if(rest.length!==1&&!(rest.length===3&&rest[1]==="--template"))throw new Error("Usage: rivunex create <name> [--template <template>]");
    const template=(rest[2]??"basic") as Template;
    if(!templates.includes(template))throw new Error("Unknown template: "+template);
    const root=await createProject(rest[0],template);
    console.log("Created "+root+" ("+template+").\nRead its README for local package setup; no dependencies were installed.");
    return 0;
  }
  if(command==="doctor"&&!rest.length){
    const checks=await doctor();for(const check of checks)console.log((check.ok?"OK":"FAIL")+"  "+check.name+" — "+check.detail);
    return checks.every(c=>c.ok)?0:1;
  }
  if(commands.includes(command as ProjectCommand)&&!rest.length){
    const argv=await projectCommand(command as ProjectCommand,process.cwd());
    // Fixed, allowlisted arguments only. Windows npm.cmd requires the command shell.
    return await new Promise<number>((resolve,reject)=>{
      const child=spawn(process.platform==="win32"?"npm.cmd":"npm",[...argv],{stdio:"inherit",shell:process.platform==="win32"});
      child.once("error",reject);child.once("exit",(code,signal)=>resolve(code??(signal?1:0)));
    });
  }
  throw new Error("Unknown command or arguments. See rivunex --help.");
}
main(process.argv.slice(2)).then(code=>{process.exitCode=code;},error=>{console.error(error instanceof Error?error.message:String(error));process.exitCode=1;});
