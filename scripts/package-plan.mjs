import {readFile,readdir,stat,mkdtemp,copyFile,cp,writeFile,mkdir,rm} from "node:fs/promises";
import {join,resolve,relative,isAbsolute,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {tmpdir} from "node:os";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
const root=fileURLToPath(new URL("../",import.meta.url));
const read=async p=>JSON.parse(await readFile(p,"utf8"));
import {webNames,webVersion} from "./web-core.mjs";
import {aiName,aiVersion,coreVersion,hasPlatinumBanner} from "./ai-release.mjs";
import {uxName,uxVersion} from "./ux-release.mjs";
import {candidateVersion} from "./release-version.mjs";
import {author,checkPackageMetadata,creatorCredit,homepage} from "./package-metadata.mjs";
const args=process.argv.slice(2);
const web=args[0]==="--web-candidate";
const ai=args[0]==="--ai-candidate";
const ux=args[0]==="--ux-candidate";
const version=ux?uxVersion:ai?aiVersion:web?webVersion:candidateVersion;
const publicCandidate=web||ai||ux||args[0]==="--public-candidate";
const pack=publicCandidate||args[0]==="--pack";
if(args.length&&(!pack||args.length!==2))throw Error("Usage: package-plan.mjs [--ux-candidate | --ai-candidate | --web-candidate | --pack | --public-candidate] NEW_OUTPUT_DIR");
const packages=new Map();
for(const entry of (await readdir(join(root,"packages"),{withFileTypes:true})).filter(e=>e.isDirectory()).sort((a,b)=>a.name.localeCompare(b.name))){
 const dir=join(root,"packages",entry.name),manifest=await read(join(dir,"package.json"));
 if(manifest.name!=="@rivunex/"+entry.name||packages.has(manifest.name))throw Error("Invalid or duplicate package name: "+entry.name);
 if(manifest.private!==true)throw Error("Development package must remain private: "+entry.name);
 if(manifest.license!=="MIT")throw Error("Expected MIT license metadata: "+entry.name);
 if(manifest.type!=="module")throw Error("Expected ESM package: "+entry.name);
 packages.set(manifest.name,{dir,manifest});
}
const done=new Set(),visiting=new Set(),order=[];
function visit(name){
 if(web&&!webNames.includes(name))throw Error("Outside web core: "+name);
 if(done.has(name))return;
 if(visiting.has(name))throw Error("Circular release dependency: "+name);
 const p=packages.get(name);if(!p)throw Error("Missing workspace dependency: "+name);
 visiting.add(name);
 for(const section of ["dependencies","optionalDependencies","peerDependencies"])for(const [dep,range] of Object.entries(p.manifest[section]??{})){
   if(dep.startsWith("@rivunex/")){
     if(!packages.has(dep)||range!==packages.get(dep).manifest.version)throw Error("Internal version mismatch: "+name+" -> "+dep);
     visit(dep);
   }
 }
 visiting.delete(name);done.add(name);order.push(name);
}
// UX is a private, independent preview; never add it to the established alpha candidate set.
// Its own reviewed release selects only the UX archive, with published AI dependencies.
const legacyNames=[...packages.keys()].filter(name=>name!=="@rivunex/ux");
for(const name of ux?[uxName]:ai?[aiName]:web?webNames:legacyNames)visit(name);
if(!ux&&done.has(uxName))throw Error("UX must not enter an existing release train");
function targets(value){
 if(typeof value==="string")return [value];
 if(value&&typeof value==="object")return Object.values(value).flatMap(targets);
 throw Error("Unsupported package export target");
}
const report={version:1,proposedVersion:version,mode:ux?"ux-candidate":ai?"ai-candidate":web?"web-core-candidate":publicCandidate?"public-candidate-validation":pack?"private-pack-validation":"plan",publicationAuthorized:false,packages:[]};
// Validate the workspace graph above, then use the published core for the standalone AI release.
for(const name of ux?[uxName]:ai?[aiName]:order){
 const {manifest:m,dir}=packages.get(name);
 const paths=[...targets(m.exports),...Object.values(m.bin??{})];
 for(const path of paths){
   if(typeof path!=="string"||!path.startsWith("./dist/")||path.includes("\\")||path.split("/").includes("..")||!(await stat(join(dir,path))).isFile())throw Error("Missing or unsafe export: "+name+" "+path);
 }
 await stat(join(dir,"README.md"));
 report.packages.push({name,currentVersion:m.version,proposedVersion:version,internalDependencies:Object.keys({...m.dependencies,...m.optionalDependencies,...m.peerDependencies}).filter(n=>n.startsWith("@rivunex/")),externalPeers:m.peerDependencies??{},exports:paths});
}
if(pack){
 const destination=resolve(args[1]);
 const rel=relative(root,destination);
 if(!isAbsolute(rel)&&rel!==".."&&!rel.startsWith(".."+sep))throw Error("Use a new output directory outside repository");
 await mkdir(destination);
 const temp=await mkdtemp(join(tmpdir(),"rivunex-pack-"));
 try{
   const funding={type:"github",url:"https://github.com/sponsors/akhi-ninja"};
   const rootReadme=await readFile(join(root,"README.md"),"utf8");
   const sponsor=rootReadme.match(/<!-- platinum:start -->([\s\S]+?)<!-- platinum:end -->/)?.[1].trim();
   if(!sponsor||!hasPlatinumBanner(sponsor))throw Error("Missing sponsor block in README.md");
   for(const item of report.packages){
     const {dir,manifest}=packages.get(item.name);
     const stage=join(temp,item.name.split("/")[1]);await mkdir(stage);
     const m=structuredClone(manifest);m.version=version;m.homepage=homepage;m.author=author;m.funding=funding;
     // Public candidate artifacts are explicitly selected; source workspaces remain private.
     // This command only packs; it never publishes.
     if(publicCandidate){delete m.private;m.publishConfig={access:"public",tag:web||ai||ux?"latest":"alpha",registry:"https://registry.npmjs.org/"};}
     if(ux){
       if(item.internalDependencies.join()!==aiName)throw Error("Review changed UX dependencies");
       m.description="Model-independent, validated generative UX and editable Rivunex TSX export";
     }
     if(ai){
       if(item.internalDependencies.join()!=="@rivunex/core")throw Error("Review changed AI dependencies");
       m.description="Provider-neutral AI, reactive agents, RAG and governance for Rivunex web apps";
     }
     for(const section of ["dependencies","optionalDependencies","peerDependencies"])for(const dep of Object.keys(m[section]??{}))if(packages.has(dep))m[section][dep]=ux?aiVersion:ai?coreVersion:version;
     m.repository={type:"git",url:"git+https://github.com/akhi-ninja/Rivunex.git",directory:"packages/"+item.name.split("/")[1]};
     await writeFile(join(stage,"package.json"),JSON.stringify(m,null,2)+"\n");
     await cp(join(dir,"dist"),join(stage,"dist"),{recursive:true});
     const sourceReadme=await readFile(join(dir,"README.md"),"utf8");
     // Preserve the historical 0.1.0 archive README exactly; the source guide is updated after publication.
     const readme=ux&&version==="0.1.0"?sourceReadme.replace("**@rivunex/ux 0.1.0** \u00b7 Initial experimental release. Available [on npm](https://www.npmjs.com/package/@rivunex/ux/v/0.1.0).\n\n```sh\nnpm install @rivunex/ux@0.1.0\n```\n\nWorkspace manifests use the existing private development version. This SDK uses published @rivunex/ai 1.2.0 and web core 1.0.0.", "**@rivunex/ux 0.1.0** \u00b7 Initial experimental release.\n\n```sh\nnpm install @rivunex/ux@0.1.0\n``` Workspace manifests use the existing private development version. The candidate uses published @rivunex/ai 1.2.0 and web core 1.0.0."):sourceReadme;
     const byline=readme.trimEnd().replace(/^# .+/,heading=>heading+"\n\n"+creatorCredit);
     const packageReadme=byline+`\n\n[Documentation](${homepage}) · [Sponsor Rivunex](${funding.url})\n\n${sponsor}\n`;
     checkPackageMetadata(m,packageReadme);
     await writeFile(join(stage,"README.md"),packageReadme);
     await copyFile(join(root,"LICENSE"),join(stage,"LICENSE"));
     const result=spawnSync("npm",["pack","--ignore-scripts","--json","--pack-destination",destination],{cwd:stage,encoding:"utf8",shell:false});
     if(result.status!==0)throw Error("npm pack failed for "+item.name+": "+result.stderr);
     const [packed]=JSON.parse(result.stdout);
     const entries=packed.files.map(f=>f.path);
     for(const path of [...item.exports.map(p=>p.slice(2)),"package.json","README.md","LICENSE"])if(!entries.includes(path))throw Error("Missing packed entry: "+item.name+" "+path);
     if(entries.some(p=>!p.startsWith("dist/")&&!["package.json","README.md","LICENSE"].includes(p)))throw Error("Unexpected packed entry: "+item.name);
     if(entries.some(p=>/(^|\/)(\.env[^/]*|\.npmrc|[^/]+\.pem|[^/]+\.key)$/i.test(p)))throw Error("Sensitive-looking packed entry: "+item.name);
     const tarball=await readFile(join(destination,packed.filename));
     Object.assign(item,{filename:packed.filename,bytes:tarball.length,sha256:createHash("sha256").update(tarball).digest("hex"),integrity:packed.integrity,fileCount:entries.length});
   }
   await writeFile(join(destination,"release-plan.json"),JSON.stringify(report,null,2)+"\n",{flag:"wx"});
 }catch(error){await rm(destination,{recursive:true,force:true});throw error;}
 finally{await rm(temp,{recursive:true,force:true});}
}
console.log(JSON.stringify(report,null,2));
