// Package only the native JS API. The development workspaces stay private and unchanged.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {lstat,mkdir,mkdtemp,readFile,readdir,realpath,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {author,creatorCredit,homepage} from "./package-metadata.mjs";

const root=await realpath(fileURLToPath(new URL("../",import.meta.url)));
const name="@rivunex/native",version="1.0.0-preview.1",core="1.0.0";
const filename="rivunex-native-"+version+".tgz";
const args=process.argv.slice(2),test=args.includes("--test-install");
const paths=args.filter(arg=>!arg.startsWith("--"));
if(paths.length!==1||args.length!==(test?2:1)||!paths[0])
  throw Error("Usage: node scripts/native-preview.mjs <empty-output-directory> [--test-install]");
const output=resolve(paths[0]);

async function checkDestination(){
  const info=await lstat(output).catch(error=>{if(error.code!=="ENOENT")throw error;});
  if(info&&(!info.isDirectory()||(await readdir(output)).length))
    throw Error("Expected an empty output directory");
}
async function source(path){
  const file=join(root,path);
  assert.equal(await realpath(file),file,"Unexpected symlink in preview inputs");
  return readFile(file,"utf8");
}
function run(cwd,command,args){
  return execFileSync(command,args,{cwd,encoding:"utf8",timeout:120000,stdio:["ignore","pipe","pipe"]});
}

async function pack(temp){
  const native=JSON.parse(await source("packages/native/package.json"));
  assert.equal(native.name,name);
  assert.equal(native.private,true);
  assert.equal(native.license,"MIT");
  assert.equal(JSON.parse(await source("packages/ui/package.json")).license,native.license);
  assert.deepEqual(Object.keys(native.dependencies).sort(),["@rivunex/core","@rivunex/ui"]);
  const manifest={
    name,version,private:true,license:native.license,author,homepage,type:"module",sideEffects:false,
    exports:native.exports,files:["dist"],dependencies:{"@rivunex/core":core}
  };
  const stage=join(temp,"package");
  await mkdir(join(stage,"dist"),{recursive:true});
  const entries=[];
  async function add(path,value){
    await writeFile(join(stage,path),value,{flag:"wx"});
    entries.push(path);
  }
  await add("package.json",JSON.stringify(manifest,null,2)+"\n");
  await add("LICENSE",await source("LICENSE"));
  await add("README.md","# Rivunex Native "+version+"\n\n"+creatorCredit+
    "\n\nPrivate local preview. Includes the MIT-licensed platform-neutral UI contract. "+
    "Platform hosts are maintained separately.\n\n"+await source("packages/native/README.md"));

  // Only explicitly declared entry points are eligible. Ignore stale / unrelated build files.
  for(const [entry,targets] of Object.entries(manifest.exports)){
    const module=entry==="."?"index":entry.slice(2);
    assert.match(entry,/^\.(?:\/[a-z][a-z0-9-]*)?$/);
    assert.deepEqual(targets,{types:"./dist/"+module+".d.ts",import:"./dist/"+module+".js"});
    for(const target of Object.values(targets)){
      const path=target.slice(2);
      const text=await source("packages/native/"+path);
      await add(path,text.replace(/from ["']@rivunex\/ui["']/g,'from "./internal-ui.js"'));
    }
  }
  for(const suffix of [".js",".d.ts"]){
    const text=await source("packages/ui/dist/index"+suffix);
    assert.doesNotMatch(text,/\b(?:import\b|from\s*["'])/,"Review new UI dependencies before packing");
    await add("dist/internal-ui"+suffix,text);
  }
  const [result]=JSON.parse(run(stage,"npm",["pack","--json","--ignore-scripts","--pack-destination",temp]));
  assert.equal(result.filename,filename);
  assert.deepEqual(result.files.map(f=>f.path).sort(),entries.sort());
  const bytes=await readFile(join(temp,filename));
  const integrity="sha512-"+createHash("sha512").update(bytes).digest("base64");
  assert.equal(result.integrity,integrity);
  return {bytes,integrity};
}

// Compile the same strict TypeScript consumer that will execute. All module
// resolution starts in this isolated installation, including declaration imports.
async function testInstall(temp){
  const dir=join(temp,"consumer");
  await mkdir(dir);
  await writeFile(join(dir,"package.json"),JSON.stringify({
    name:"native-preview-consumer",private:true,type:"module",
    dependencies:{[name]:"file:../"+filename,"@rivunex/core":core}
  }));
  run(dir,"npm",["install","--ignore-scripts","--no-fund","--no-audit","--prefer-offline",
    "--registry=https://registry.npmjs.org/","--fetch-retries=1","--workspaces=false"]);
  const installed=join(dir,"node_modules/@rivunex");
  assert.deepEqual((await readdir(installed)).sort(),["core","native","reactivity"]);
  for(const [pkg,expected] of [["native",version],["core",core],["reactivity",core]]){
    const path=join(installed,pkg);
    assert.equal(await realpath(path),path);
    assert.equal(JSON.parse(await readFile(join(path,"package.json"),"utf8")).version,expected);
  }
  await writeFile(join(dir,"consumer.ts"),`
import {onMount,signal} from "@rivunex/core";
import {mountNative,type NativeHost} from "@rivunex/native";
import {createNativeUI} from "@rivunex/native/ui";
import {createNativeNavigation} from "@rivunex/native/navigation";
import {startNativeApplication} from "@rivunex/native/application";
import {createDeviceAPI} from "@rivunex/native/device";
import {createOfflineCollection} from "@rivunex/native/offline";

for(const exported of [createNativeNavigation,startNativeApplication,createDeviceAPI,createOfflineCollection]){
  if(typeof exported!=="function")throw Error("Missing native entry");
}
type View={children:View[];text?:string};
const host:NativeHost<View>={
  platform:"test",protocolVersion:1,
  create(){return {children:[]};},
  set(view,key,value){if(key==="text")view.text=String(value);},
  insert(parent,view){parent.children.push(view);},
  remove(parent,view){parent.children.splice(parent.children.indexOf(view),1);},
  destroy(){},listen(){return ()=>{};}
};
const root:View={children:[]},ui=createNativeUI<View>(),label=signal("first");
let mounted=false;
const stop=mountNative(host,root,()=>{
  onMount(()=>{mounted=true;return ()=>{mounted=false;};});
  return ui.Text({value:label});
},{});
const text=()=>root.children[0]?.text;
if(!mounted||text()!=="first")throw Error("Mount failed");
label.set("second");
if(text()!=="second")throw Error("Binding failed");
stop();
if(mounted||root.children.length)throw Error("Cleanup failed");
`);
  run(dir,process.execPath,[join(root,"node_modules/typescript/bin/tsc"),"--strict","--module","NodeNext","--target","ES2022","consumer.ts"]);
  run(dir,process.execPath,["consumer.js"]);
}

await checkDestination();
const temp=await mkdtemp(join(await realpath(tmpdir()),"rivunex-native-preview-"));
try{
  assert.ok(!temp.startsWith(root+sep),"Use a system temporary directory outside the workspace");
  const {bytes,integrity}=await pack(temp);
  if(test)await testInstall(temp);
  await checkDestination();
  await mkdir(output,{recursive:true});
  await writeFile(join(output,filename),bytes,{flag:"wx"});
  console.log(JSON.stringify({name,version,private:true,filename,bytes:bytes.length,
    sha256:createHash("sha256").update(bytes).digest("hex"),integrity,installTest:test?"passed":"skipped"},null,2));
}finally{
  // Never clean up the caller's destination, even on a failed installation.
  await rm(temp,{recursive:true,force:true});
}
