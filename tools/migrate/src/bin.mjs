#!/usr/bin/env node
import {readProject,writeCandidate} from "./project.mjs";
import {migrate} from "./workflow.mjs";
import {createReview} from "./ai.mjs";

const HELP=`Rivunex AI Migrate (experimental 0.1.0; source preview)
  rivunex-migrate analyze <react-project-or-component-file> [--json]
  rivunex-migrate migrate <react-project-or-component-file> --out <new-directory> [--json]
  Optional for either command: --ai --provider openai|anthropic|gemini --model <id> --allow-source-sharing
  No model calls by default. No execution of source, installs, overwrite, or deployment.
  Exit 0 = static candidate; 2 = review required; 1 = invalid input or error.`;
export async function main(args){
  if(!args.length||["--help","help"].includes(args[0])){console.log(HELP);return 0;}
  const [command,input,...flags]=args;
  if(!["analyze","migrate"].includes(command)||!input||input.startsWith("--"))throw Error("Invalid command. Use --help.");
  const options=Object.create(null);
  for(let i=0;i<flags.length;i++){
    const flag=flags[i];if(Object.hasOwn(options,flag))throw Error("Duplicate option "+flag);
    if(["--out","--provider","--model"].includes(flag)){const value=flags[++i];if(!value||value.startsWith("--"))throw Error("Missing value for "+flag);options[flag]=value;}
    else if(["--json","--ai","--allow-source-sharing"].includes(flag))options[flag]=true;
    else throw Error("Unknown option "+flag);
  }
  if(command==="migrate"&&!options["--out"]||command==="analyze"&&options["--out"])throw Error("--out is required only for migrate");
  if(!options["--ai"]&&(options["--provider"]||options["--model"]||options["--allow-source-sharing"]))throw Error("AI options require --ai");
  const advise=options["--ai"]?createReview({provider:options["--provider"],model:options["--model"],allowSourceSharing:!!options["--allow-source-sharing"]}):undefined;
  const project=await readProject(input);
  const result=await migrate({...project,advise});
  let output=null;
  if(command==="migrate"&&result.status==="candidate")output=await writeCandidate(options["--out"],project,result);
  if(options["--json"])console.log(JSON.stringify({...result,output},null,2));
  else{
    for(const stage of result.stages)console.log(stage.status.toUpperCase().padEnd(8),stage.name,"—",stage.detail);
    for(const issue of result.issues)console.log(`[${issue.code}] line ${issue.line}: ${issue.message}`);
    if(result.aiReview)console.log("AI review ("+result.aiReview.status+"):",result.aiReview.text);
    console.log(result.status==="candidate"?"Static migration candidate.": "Review required. No migrated app written.");
    if(output)console.log("New output: "+output+"\nOriginal unchanged. Next: cd into output, npm install --ignore-scripts, npm run build.");
    console.log(result.verification);
  }
  return result.status==="candidate"?0:2;
}
main(process.argv.slice(2)).then(code=>{process.exitCode=code},error=>{console.error(error instanceof Error?error.message:"Migration failed");process.exitCode=1;});

