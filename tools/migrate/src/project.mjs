import {lstat,readFile,readdir,realpath,mkdir,writeFile} from "node:fs/promises";
import ts from "typescript";
import {resolve,dirname,join,relative,isAbsolute,sep,basename} from "node:path";
import {inspectReact,MAX_SOURCE} from "./react.mjs";
import {inspectSource} from "./adapters.mjs";
import {checkCss} from "./workflow.mjs";
const issue=(code,message)=>({code,message,line:1,severity:"blocker"});
const cssPath=/^\.\/[A-Za-z0-9_-]+\.css$/;
const sizeLimit=64_000;
async function read(path,limit=sizeLimit){
  const st=await lstat(path);if(!st.isFile()||st.isSymbolicLink()||st.size>limit)throw Error("Expected a bounded regular file: "+basename(path));
  const bytes=await readFile(path);if(bytes.length>limit)throw Error("File exceeds limit: "+basename(path));
  return new TextDecoder("utf-8",{fatal:true}).decode(bytes);
}
async function exists(path){try{return await lstat(path)}catch(e){if(e.code==="ENOENT")return null;throw e;}}
// Normalize whitespace and statement delimiters without changing quoted content.
const norm=s=>s.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[\s;]+/g,token=>token.startsWith("'")?'"'+token.slice(1,-1)+'"':token.startsWith('"')?token:"");
const validSyntax=(s,kind)=>!ts.createSourceFile("entry."+kind,s,ts.ScriptTarget.Latest,true,kind==="tsx"?ts.ScriptKind.TSX:ts.ScriptKind.TS).parseDiagnostics.length;
function bootstrap(source,appFile){
  // Accept only the explicit known Vite setup, not arbitrary constructors or side effects.
  if(!validSyntax(source,"tsx"))return null;
  const statements=source.split(/\r?\n/).filter(s=>s.trim()&&!s.trim().startsWith("//"));
  const imports=[],body=[];
  for(const line of statements){if(/^\s*import\s/.test(line))imports.push(norm(line));else body.push(line);}
  const set=new Set(imports),styles=[],order=[];
  if(set.size!==imports.length)return null;
  let App=false,root=false,strict=false;
  for(const i of imports){
    if(i==='import{StrictMode}from"react"'){strict=true;continue;}
    if(i==='import{createRoot}from"react-dom/client"'){root=true;continue;}
    const app=i.match(/^importAppfrom"\.\/(App(?:\.(?:tsx|jsx))?)"$/);
    if(app&&(app[1]==="App"||app[1]===appFile)&&!App){App=true;order.push("app");continue;}
    const style=i.match(/^import"(\.\/[A-Za-z0-9_-]+\.css)"$/);
    if(style){styles.push(style[1]);order.push(style[1]);continue;}
    return null;
  }
  const accepted=new Set([...(strict?['createRoot(document.getElementById("root")!).render(<StrictMode><App/></StrictMode>)','createRoot(document.getElementById("root")).render(<StrictMode><App/></StrictMode>)']:[]),'createRoot(document.getElementById("root")!).render(<App/>)','createRoot(document.getElementById("root")).render(<App/>)']);
  return App&&root&&accepted.has(norm(body.join("\n")))?{styles,order}:null;
}
function htmlTitle(source,mainFile){
  const match=/^\s*<!doctype html>\s*<html lang="([A-Za-z-]{1,16})">\s*<head>\s*<meta charset="UTF-8"\s*\/?\s*>\s*<meta name="viewport" content="width=device-width, initial-scale=1(?:\.0)?"\s*\/?\s*>\s*<title>([A-Za-z0-9 ._()!?:-]{1,100})<\/title>\s*<\/head>\s*<body>\s*<div id="root"><\/div>\s*<script type="module" src="\/src\/main\.(tsx|jsx)"><\/script>\s*<\/body>\s*<\/html>\s*$/i.exec(source);
  return match&&"main."+match[3]===mainFile?{lang:match[1],title:match[2]}:null;
}
export async function readProject(input){
  const absolute=resolve(input),st=await lstat(absolute);
  if(st.isSymbolicLink())throw Error("Source cannot be a symlink");
  const real=await realpath(absolute),projectIssues=[],styles=Object.create(null),bootstrapStyles=Object.create(null);
  let framework="React",source,sourceRoot=real,mainOrder=["app"],title="Migrated Rivunex app",lang="en",base;
  async function style(path,target){
    if(!cssPath.test(path))return;
    try{const value=await read(join(base,path));if(!checkCss(value))throw Error("CSS needs review");target[path]=value;}
    catch{projectIssues.push(issue("CSS_INTEGRATION","Missing or unsupported stylesheet "+path));}
  }
  if(st.isFile()){
    if(real.endsWith(".vue"))framework="Vue";
    else if(real.endsWith(".ts"))framework="Angular";
    else if(!/\.(tsx|jsx)$/.test(real))throw Error("Source file must be .tsx, .jsx, .vue or Angular .ts");
    source=await read(real,MAX_SOURCE);base=dirname(real);sourceRoot=null;
  }else if(st.isDirectory()){
    const manifest=JSON.parse(await read(join(real,"package.json")));
    const deps=manifest.dependencies??{},dev=manifest.devDependencies??{};
    if(!deps.react||!deps["react-dom"]||!(deps.vite||dev.vite))projectIssues.push(issue("PROJECT_TYPE","Expected a React/React DOM Vite project."));
    const extra=Object.keys(deps).filter(x=>!["react","react-dom"].includes(x));
    if(extra.length)projectIssues.push(issue("DEPENDENCIES","Additional runtime dependencies require review: "+extra.slice(0,12).join(", ")));
    base=join(real,"src");const srcStat=await lstat(base);
    if(!srcStat.isDirectory()||srcStat.isSymbolicLink())throw Error("Expected regular src directory");
    const entries=await readdir(base,{withFileTypes:true});
    if(entries.length>100)throw Error("Source folder exceeds migration limit");
    const apps=entries.filter(x=>/^App\.(tsx|jsx)$/.test(x.name)&&x.isFile());
    const mains=entries.filter(x=>/^main\.(tsx|jsx)$/.test(x.name)&&x.isFile());
    if(apps.length!==1||mains.length!==1)throw Error("Expected one src/App.tsx|jsx and one src/main.tsx|jsx");
    source=await read(join(base,apps[0].name),MAX_SOURCE);
    const boot=bootstrap(await read(join(base,mains[0].name)),apps[0].name);
    if(!boot)projectIssues.push(issue("BOOTSTRAP","Unsupported React root/bootstrap; providers, custom startup and multiline imports require review."));
    else{mainOrder=boot.order;for(const css of boot.styles)await style(css,bootstrapStyles);}
    const html=htmlTitle(await read(join(real,"index.html")),mains[0].name);
    if(!html)projectIssues.push(issue("HTML_ENTRY","Expected a simple Vite HTML shell with charset, viewport, title, root and one module script; custom HTML/assets need review."));
    else{title=html.title;lang=html.lang;}
    const configFiles=(await readdir(real)).filter(x=>/^vite\.config\./.test(x));
    if(configFiles.length>1)projectIssues.push(issue("VITE_CONFIG","Multiple Vite config files require review."));
    for(const config of configFiles){
      const configSource=await read(join(real,config)),v=norm(configSource);
      if(!validSyntax(configSource,"ts")||!['import{defineConfig}from"vite"importreactfrom"@vitejs/plugin-react"exportdefaultdefineConfig({plugins:[react()]})','import{defineConfig}from"vite"importreactfrom"@vitejs/plugin-react"exportdefaultdefineConfig({plugins:[react()],})'].includes(v))
        projectIssues.push(issue("VITE_CONFIG","Custom Vite configuration requires review."));
    }
    const publicDir=await exists(join(real,"public"));
    if(publicDir&&(!publicDir.isDirectory()||publicDir.isSymbolicLink()||(await readdir(join(real,"public"))).length))projectIssues.push(issue("PUBLIC_ASSETS","Public assets are not copied automatically."));
    const info=inspectReact(source),allowed=new Set([apps[0].name,mains[0].name,...info.css.map(x=>x.slice(2)),...(boot?.styles??[]).map(x=>x.slice(2))]);
    for(const e of entries){
      if(e.name==="vite-env.d.ts"&&e.isFile()&&/^\s*\/\/\/\s*<reference types="vite\/client"\s*\/>\s*$/.test(await read(join(base,e.name))))continue;
      if(!allowed.has(e.name)||!e.isFile()||e.isSymbolicLink())projectIssues.push(issue("EXTRA_SOURCE","Unconverted source or asset: "+e.name));
    }
  }else throw Error("Expected source file or project folder");
  const analysis=inspectSource(framework,source);
  for(const path of analysis.css)await style(path,styles);
  return {framework,source,styles,bootstrapStyles,projectIssues,sourceRoot,inputPath:real,mainOrder,title,lang};
}
function within(root,path){const rel=relative(root,path);return rel===""||(!isAbsolute(rel)&&rel!==".."&&!rel.startsWith(".."+sep));}
const json=o=>JSON.stringify(o,null,2)+"\n";
// Shared with the hosted, fixed project walkthrough. Serialize exactly the
// same file set as the CLI, without executing or installing any source.
export function candidateFiles(project,result){
  if(result.status!=="candidate"||!result.code||result.issues.length)throw Error("Blocked migration cannot create output.");
  const manifest={name:"rivunex-migrated",private:true,type:"module",scripts:{dev:"vite",build:"tsc --noEmit && vite build",preview:"vite preview"},dependencies:{"@rivunex/core":"1.0.0","@rivunex/runtime-dom":"1.0.0"},devDependencies:{"@rivunex/compiler":"1.0.0","@rivunex/vite":"1.0.0",typescript:"5.9.3",vite:"8.4.2"}};
  const appImports=project.mainOrder.map(s=>s==="app"?'import App from "./App";':'import '+JSON.stringify(s)+';').join("\n");
  const files={
    "package.json":json(manifest),"vite.config.mjs":'import { rivunex } from "@rivunex/vite";\nexport default { plugins: [rivunex()] };\n',
    "tsconfig.json":json({compilerOptions:{target:"ES2022",module:"ESNext",moduleResolution:"Bundler",jsx:"react-jsx",jsxImportSource:"@rivunex/compiler",strict:true,noEmit:true,types:[]},include:["src/**/*.tsx"]}),
    "index.html":`<!doctype html>\n<html lang="${project.lang}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${project.title}</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>\n`,
    "src/App.tsx":result.code,"src/main.tsx":'import { mount } from "@rivunex/runtime-dom";\n'+appImports+'\nmount(document.querySelector("#root")!, App, {});\n',
    "migration-report.json":json({...result,code:undefined}),"README.md":"# Migrated Rivunex candidate\n\nOriginal source was not changed. Review migration-report.json. This candidate passed static compiler/structure checks only.\n\nRun npm install --ignore-scripts, npm run build, npm run dev in this trusted generated directory. Re-run original user flows, accessibility and visual checks before deployment.\n"
  };
  for(const [path,value] of Object.entries({...project.styles,...project.bootstrapStyles})){
    if(!cssPath.test(path)||!checkCss(value))throw Error("Invalid CSS output");
    files["src/"+path.slice(2)]=value;
  }
  return files;
}
export async function writeCandidate(destination,project,result){
  if(result.status!=="candidate"||!result.code||result.issues.length)throw Error("Blocked migration cannot create output.");
  const requested=resolve(destination);
  // Resolve parent before reserving a new directory; never write into the input tree or overwrite.
  const root=join(await realpath(dirname(requested)),basename(requested));
  if(project.sourceRoot&&within(project.sourceRoot,root)||root===project.inputPath)throw Error("Output must be outside the source project");
  const files=candidateFiles(project,result);
  // The operation is fail-closed and never removes a directory. On I/O failure, leave the
  // partial new output for explicit inspection rather than deleting user data.
  await mkdir(root);
  await mkdir(join(root,"src"));
  for(const [p,value] of Object.entries(files))await writeFile(join(root,p),value,{encoding:"utf8",flag:"wx"});
  return root;
}

