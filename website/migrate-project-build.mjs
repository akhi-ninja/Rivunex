import {execFileSync} from "node:child_process";
import {mkdtemp,rm} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
import {build} from "vite";
import {zipSync,strToU8} from "fflate";
import {migrateProjectDemo,materializeProject,projectDigest} from "../tools/migrate/src/project-demo.mjs";

const type=name=>name.endsWith(".html")?"text/html":name.endsWith(".css")?"text/css":name.endsWith(".js")?"text/javascript":null;
const zip=(name,files)=>zipSync(Object.fromEntries(Object.entries(files).map(([path,content])=>[name+"/"+path,strToU8(content)])));
export async function buildProjectWalkthrough(){
  const root=fileURLToPath(new URL("../",import.meta.url));
  const dir=await mkdtemp(join(root,".migration-project-"));
  try{
    const demo=await migrateProjectDemo();
    if(!demo.outputFiles||demo.result.stages.some(stage=>stage.status!=="passed"))throw Error("Fixed React project did not migrate");
    const source=join(dir,"react"),target=join(dir,"rivunex");
    await materializeProject(source,demo.sourceFiles);await materializeProject(target,demo.outputFiles);
    const sourcePrefix="migration-project/react-"+projectDigest(demo.sourceFiles).slice(0,16)+"/";
    const targetPrefix="migration-project/rivunex-"+demo.previewDigest.slice(0,16)+"/";
    const files=[];
    for(const [project,prefix] of [[source,sourcePrefix],[target,targetPrefix]]){
      // Run a normal production Vite build for the actual complete project.
      // Source uses its tsconfig automatic JSX transform; target loads its
      // generated Rivunex Vite configuration. No remote or user code is loaded.
      execFileSync(process.execPath,[join(root,"node_modules/typescript/bin/tsc"),"--noEmit"],{cwd:project,encoding:"utf8",stdio:"pipe"});
      const result=await build({root:project,base:"./",publicDir:false,logLevel:"warn",build:{write:false,minify:true}});
      const output=(Array.isArray(result)?result:[result]).flatMap(x=>x.output);
      if(!output.some(x=>x.fileName==="index.html"))throw Error("Missing complete project HTML output");
      for(const asset of output){
        const contentType=type(asset.fileName);
        if(!contentType)throw Error("Unexpected preview build asset "+asset.fileName);
        let content=asset.type==="chunk"?asset.code:asset.source;
        if(asset.fileName==="index.html"){
          if(typeof content!=="string")throw Error("Expected HTML string");
          content=content.replace("</head>",'<meta name="robots" content="noindex, nofollow"></head>');
        }
        files.push({path:prefix+asset.fileName,contentType,content});
      }
    }
    const manifest={sample:demo.sample,sourceFiles:demo.sourceFiles,previewDigest:demo.previewDigest,sourcePreview:"/"+sourcePrefix,targetPreview:"/"+targetPrefix,sourceZip:"/migration-project/react-source.zip",targetZip:"/migration-project/rivunex-project.zip"};
    files.push({path:"migration-project/manifest.json",contentType:"application/json",content:JSON.stringify(manifest)},
      {path:manifest.sourceZip.slice(1),contentType:"application/zip",content:zip("sprint-review-react",demo.sourceFiles)},
      {path:manifest.targetZip.slice(1),contentType:"application/zip",content:zip("rivunex-migrated",demo.outputFiles)});
    return files;
  }finally{await rm(dir,{recursive:true,force:true});}
}
