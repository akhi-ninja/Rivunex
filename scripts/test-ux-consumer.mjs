import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {copyFile,mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {uxName,uxVersion} from "./ux-release.mjs";
import {aiName,aiVersion,coreVersion} from "./ai-release.mjs";

const fromRegistry=process.argv[3]==="--from-registry";
if(process.argv.length!==(fromRegistry?4:3))throw Error("Expected UX archive and optional --from-registry");
const archive=resolve(process.argv[2]),registry="https://registry.npmjs.org/";
const cwd=await mkdtemp(join(tmpdir(),"rivunex-ux-consumer-"));
const run=(command,...args)=>execFileSync(command,args,{cwd,stdio:"inherit",timeout:180000});
try{
  await copyFile(archive,join(cwd,"candidate.tgz"));
  const integrity="sha512-"+createHash("sha512").update(await readFile(join(cwd,"candidate.tgz"))).digest("base64");
  await writeFile(join(cwd,"package.json"),JSON.stringify({name:"ux-consumer",private:true,type:"module",
    dependencies:{[uxName]:fromRegistry?uxVersion:"file:./candidate.tgz"}}));
  run("npm","install","--ignore-scripts","--no-audit","--no-fund","--strict-peer-deps","--registry="+registry);
  const {packages}=JSON.parse(await readFile(join(cwd,"package-lock.json"),"utf8"));
  const versions={[uxName]:uxVersion,[aiName]:aiVersion,"@rivunex/core":coreVersion,"@rivunex/reactivity":coreVersion};
  assert.deepEqual(Object.keys(packages).filter(Boolean).sort(),Object.keys(versions).map(name=>"node_modules/"+name).sort());
  for(const [name,version] of Object.entries(versions)){
    const pkg=packages["node_modules/"+name];assert.equal(pkg.version,version);
    if(name!==uxName||fromRegistry)assert.equal(new URL(pkg.resolved).origin,new URL(registry).origin);
    if(name===uxName)assert.equal(pkg.integrity,integrity);
  }
  if(fromRegistry){
    const {checkUXProvenance}=await import("./web-provenance.mjs");
    const audit=execFileSync("npm",["audit","signatures","--json","--include-attestations","--registry="+registry],{cwd,encoding:"utf8",maxBuffer:32*1024*1024,timeout:300000});
    checkUXProvenance(JSON.parse(audit),[{name:uxName,integrity}],process.env.CANDIDATE_SHA);
  }
  await writeFile(join(cwd,"consumer.ts"),`import {parseUXDocument,renderUXPreview,exportUXSource,type UXDocument} from "@rivunex/ux";
import {createUXEngine} from "@rivunex/ux/server";
import {createModelRouter} from "@rivunex/ai/server";
const document:UXDocument=parseUXDocument({version:1,title:"Consumer fixture",subtitle:"Illustrative",theme:{background:"#ffffff",surface:"#ffffff",text:"#111111",muted:"#444444",accent:"#333333",onAccent:"#ffffff",radius:"medium",density:"comfortable"},sections:[{kind:"text",heading:"Test",body:"<script>alert(1)</script>"}]});
let calls=0;
const router=createModelRouter({routes:[{name:"fixture",model:"fixture",provider:{async generate(req){
 calls++;
 if(calls===2&&!req.messages.at(-1)?.content.includes("previous"))throw Error("Missing revision");
 return {text:JSON.stringify(document),usage:{outputTokens:14}};
}}}]});
const ux=createUXEngine({client:router});
const first=await ux.generate({prompt:"Design a page"});
const second=await ux.generate({prompt:"Revise",previous:first.document});
if(calls!==2||second.document.title!==document.title||first.usage?.outputTokens!==14)throw Error("Generation failed");
const html=renderUXPreview(second.document),source=exportUXSource(second.document);
if(html.includes("<script>")||!html.includes("&lt;script&gt;")||!source.tsx.includes("Experience")||!source.css.includes(".rvux"))throw Error("Export or escaping failed");
try{parseUXDocument({...document,rawHTML:"bad"});throw Error("Accepted rawHTML");}catch(error){if(!(error instanceof Error)||error.message==="Accepted rawHTML")throw error;}
`);
  run(process.execPath,fileURLToPath(new URL("../node_modules/typescript/bin/tsc",import.meta.url)),"--strict","--target","ES2022","--module","NodeNext","consumer.ts");
  run(process.execPath,"consumer.js");
  console.log("Verified independent "+uxName+"@"+uxVersion+" install, public dependencies, generation/revision and safe export");
}finally{await rm(cwd,{recursive:true,force:true});}
