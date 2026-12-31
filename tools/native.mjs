import { build, normalizePath } from "vite";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync, watch, lstatSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pilotConfig } from "../examples/heyoven-native/vite.config.mjs";
import { readHeyOven } from "../examples/heyoven-native/live.mjs";

const root = fileURLToPath(new URL("../",import.meta.url));
const example = join(root,"examples/heyoven-native");
const usage = `Rivunex Native · run after npm run build
  node tools/native.mjs init <name> <reverse.dns.id>
  node tools/native.mjs bundle [name]       # bundled catalog
  node tools/native.mjs bundle-live         # HeyOven public catalog
  node tools/native.mjs dev [name]          # rebuild on local TS/JSON edits
  node tools/native.mjs doctor
  node tools/native.mjs debug|release android|ios [name]
Use an omitted name for the reference pilot. No app is uploaded.`;
const [command, ...args] = process.argv.slice(2);
const platformBuild = command==="debug" || command==="release";
const name = platformBuild ? args[1] : args[0];
if (name && !/^[a-z][a-z0-9-]{0,39}$/.test(name)) throw Error("Choose a lowercase project name");
const appDir = name ? join(root,"examples","native-"+name) : example;
const platformDir = name ? join(appDir,"native") : join(root,"native");
const android = join(platformDir,"android");
const ios = join(platformDir,"ios");
const resources = ["android/app/src/main/assets/heyoven.js","ios/Tests/RivunexIOSTests/Fixtures/heyoven.js"];
const marker = join(appDir,"native-project.json");

function initialize(id) {
  if(!name || !/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){2,}$/.test(id??"") || id.length>120 || id==="dev.rivunex.pilot")
    throw Error("Use a new three-part application ID");
  mkdirSync(appDir); // no clobber, including an existing link
  const copy = (source,destination) => {
    mkdirSync(destination,{recursive:true});
    for (const entry of readdirSync(source,{withFileTypes:true})) {
      const src=join(source,entry.name);
      const dest=join(destination,entry.name);
      if (entry.isDirectory() && !entry.name.startsWith(".") &&
        !["node_modules","dist","DerivedData","build","xcuserdata","Pods","androidTest"].includes(entry.name))
        copy(src,dest);
      if (!entry.isFile() || !/\.(kt|swift|plist|xml|xcscheme|pbxproj|gradle\.kts)$/.test(entry.name) && entry.name!=="gradle.properties") continue;
      // Keep source namespaces intact. The install IDs and incoming links are per app.
      const content=readFileSync(src,"utf8")
        .replaceAll("applicationId = \"dev.rivunex.pilot\"", 'applicationId = "' + id + '"')
        .replaceAll("PRODUCT_BUNDLE_IDENTIFIER = dev.rivunex.pilot;", "PRODUCT_BUNDLE_IDENTIFIER = "+id+";")
        .replaceAll("rivunexpilot",id.replaceAll(".","-"));
      writeFileSync(dest,content,{flag:"wx"});
    }
  };
  for (const file of ["main.ts","catalog.json","tsconfig.json"]) {
    const content=readFileSync(join(example,file),"utf8").replaceAll("rivunexpilot",id.replaceAll(".","-"));
    writeFileSync(join(appDir,file),content,{flag:"wx"});
  }
  for (const target of ["ios","android"]) copy(join(root,"native",target),join(platformDir,target));
  // SwiftPM compiles the library without needing the reference pilot's test target.
  const manifest=join(ios,"Package.swift");
  writeFileSync(manifest,readFileSync(manifest,"utf8").split("\n").filter(l=>!l.includes(".testTarget(")).join("\n"));
  writeFileSync(marker,JSON.stringify({name,id},null,2)+"\n",{flag:"wx"});
  writeFileSync(join(appDir,".gitignore"),"dist/\n**/build/\n.gradle/\n**/local.properties\n**/xcuserdata/\n**/.swiftpm/\n**/*.jks\n**/*.keystore\n**/*.p12\n**/*.mobileprovision\n**/signing.properties\n"+resources.map(p=>"native/"+p).join("\n")+"\n");
  console.log("Created HeyOven-based workspace example",appDir);
}
async function bundle(live=false) {
  if(name && (!existsSync(marker)||JSON.parse(readFileSync(marker,"utf8")).name!==name)) throw Error("Initialize the native project first");
  const data = live ? await readHeyOven() : undefined;
  if(data) console.log("Read HeyOven recipes:",data.map(d=>d.title).join(", "));
  const config = pilotConfig(normalizePath(appDir),data);
  await build({...config,configFile:false,envDir:false,publicDir:false,mode:"production"});
  for(const relative of resources) {
    const dest=join(platformDir,relative);
    mkdirSync(dirname(dest),{recursive:true});
    if(existsSync(dest) && !lstatSync(dest).isFile()) throw Error("Expected a regular bundle destination");
    copyFileSync(join(appDir,"dist/assets/heyoven.js"),dest);
  }
}
function run(bin,argv,cwd) {
  const result=spawnSync(bin,argv,{stdio:"inherit",cwd});
  if(result.error) throw result.error;
  if(result.status!==0) throw Error(bin+" failed");
}
async function compile(target,signed) {
  if(target!=="ios" && target!=="android") throw Error(usage);
  const required = target==="ios"?["RIVUNEX_TEAM","RIVUNEX_EXPORT_PLIST"]:
    ["RIVUNEX_KEYSTORE","RIVUNEX_KEY_ALIAS","RIVUNEX_STORE_PASSWORD","RIVUNEX_KEY_PASSWORD"];
  if(signed) {
    for(const k of required) if(!process.env[k]) throw Error("Missing "+k);
    if(!name)throw Error("Initialize your own bundle ID before signing");
    if(target==="ios") {
      // Never request App Store uploads from export options.
      const result=spawnSync("plutil",["-extract","destination","raw","-o","-",resolve(process.env.RIVUNEX_EXPORT_PLIST)],{encoding:"utf8"});
      if(result.status!==0 || result.stdout.trim()!=="export") throw Error("Set destination=export in the export options");
    }
  }
  await bundle();
  if(target==="android") return run("gradle",["--no-daemon",...(signed?
    ["-PsignPilot=true",":app:bundleRelease"]: [":app:assembleDebug"])],android);
  const flags=["-project","Pilot/HeyOven.xcodeproj","-scheme","HeyOven"];
  if(!signed) return run("xcodebuild",[...flags,"-destination","generic/platform=iOS Simulator",
    "-derivedDataPath",join(appDir,"dist/DerivedData"),"build","CODE_SIGNING_ALLOWED=NO"],ios);
  const archive=join(appDir,"dist/Pilot.xcarchive");
  run("xcodebuild",[...flags,"-destination","generic/platform=iOS","-archivePath",archive,
    "archive","DEVELOPMENT_TEAM="+process.env.RIVUNEX_TEAM],ios);
  run("xcodebuild",["-exportArchive","-archivePath",archive,"-exportPath",join(appDir,"dist/ipa"),
    "-exportOptionsPlist",resolve(process.env.RIVUNEX_EXPORT_PLIST)],ios);
}

if(command==="init" && args.length===2) initialize(args[1]);
else if(command==="bundle" && args.length<=1) await bundle();
else if(command==="bundle-live" && !args.length) await bundle(true);
else if(command==="doctor" && !args.length) {
  console.log("Node",process.version);
  for(const [bin,flag] of [["java","-version"],["gradle","--version"],["adb","version"],["xcodebuild","-version"]]) {
    const check=spawnSync(bin,[flag],{encoding:"utf8"});
    console.log(bin,check.status===0?(check.stdout||check.stderr).trim().split("\n").find(l=>/\d/.test(l)):"unavailable");
  }
} else if(command==="dev" && args.length<=1) {
  await bundle();
  console.log("Watching TS and catalog edits. Rebuild the native app to reload its embedded bundle.");
  let timer,queue=Promise.resolve();
  watch(appDir,(_event,f)=>{
    if(f && /\.(ts|json)$/.test(f)) {
      clearTimeout(timer);
      timer=setTimeout(()=>{queue=queue.then(()=>bundle()).catch(e=>console.error(e.message));},150);
    }
  });
} else if(platformBuild && args.length<=2) await compile(args[0],command==="release");
else if(!command || command==="--help") console.log(usage);
else throw Error(usage);
