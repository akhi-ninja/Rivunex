export const templates=["basic","ssg","ssr","fullstack"] as const;
export type Template=typeof templates[number];
export type ProjectFiles=Readonly<Record<string,string>>;
const json=(value:unknown)=>JSON.stringify(value,null,2)+"\n";
const version="0.1.0-alpha.2";
export function projectFiles(name:string,template:Template):ProjectFiles{
  if(!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(name))throw new Error("Use a lowercase project name (letters, digits, hyphens, underscores)");
  if(!templates.includes(template))throw new Error("Unknown template: "+template);
  const dependencies:Record<string,string>={};
  const devDependencies:Record<string,string>={typescript:"~5.9.3","@types/node":"^22.0.0"};
  const add=(...names:string[])=>{for(const n of names)dependencies["@rivunex/"+n]=version;};
  const scripts:Record<string,string>={};
  const files:Record<string,string>=Object.create(null);
  const web=template==="basic";
  if(web){
    add("core","runtime-dom");
    Object.assign(devDependencies,{"@rivunex/compiler":version,"@rivunex/vite":version,vite:"^8.4.2"});
    Object.assign(scripts,{dev:"vite",build:"npm run typecheck && vite build",preview:"vite preview",typecheck:"tsc --noEmit"});
    files["index.html"]='<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+name+'</title></head><body><main id="app"></main><script type="module" src="/src/main.tsx"></script></body></html>\n';
    files["src/main.tsx"]='import {signal} from "@rivunex/core";\nimport {mount} from "@rivunex/runtime-dom";\nconst App=()=>{\n  const count=signal(0);\n  return <section><h1>Welcome to Rivunex</h1><p>Count: {count()}</p><button type="button" onClick={()=>count.update(n=>n+1)}>Increment</button></section>;\n};\nmount(document.querySelector("#app")!,App,{});\n';
    files["vite.config.mjs"]='import {defineConfig} from "vite";\nimport {rivunex,runtimeBoundaries} from "@rivunex/vite";\nexport default defineConfig({plugins:[runtimeBoundaries(),rivunex()],build:{modulePreload:{polyfill:false}}});\n';
  }else if(template==="ssg"){
    add("ssg","runtime-server");
    Object.assign(scripts,{build:"npm run typecheck && tsc -p tsconfig.build.json && node build/main.js",typecheck:"tsc --noEmit"});
    files["src/main.ts"]='import {generateStaticSite} from "@rivunex/ssg";\nimport {writeStaticSite} from "@rivunex/ssg/node";\nimport {element,text} from "@rivunex/runtime-server";\nconst site=await generateStaticSite({origin:process.env.SITE_ORIGIN??"https://example.com",pages:[{path:"/",meta:{title:"Welcome to Rivunex"},render:()=>element("main",{},[element("h1",{},[text("Welcome to Rivunex")])])}]});\nawait writeStaticSite(site,process.argv[2]??"dist");\n';
  }else{
    add("server","runtime-server");
    Object.assign(scripts,{dev:"npm run build && node --watch build/main.js",build:"tsc -p tsconfig.build.json",serve:"node build/main.js",typecheck:"tsc --noEmit"});
    files["src/app.ts"]=`import {createServer,json,pageHandler} from "@rivunex/server";
import {element,text} from "@rivunex/runtime-server";

export default createServer({routes:[
  {method:"GET",path:"/",handler:pageHandler(()=>({
    meta:{title:"Welcome to Rivunex"},
    mount:element("main",{},[element("h1",{},[text("Welcome to Rivunex")])])
  }))},
  {method:"GET",path:"/api/health",handler:()=>json({ok:true})},${template==="fullstack"?'\n  {method:"GET",path:"/api/products",handler:()=>json([{id:1,name:"Sample product"}])},':''}
]});
`;
    files["src/handler.ts"]=`import {createNodeHandler} from "@rivunex/server/node";
import app from "./app.js";

const origin=process.env.SITE_ORIGIN;
if(!origin)throw Error("Set SITE_ORIGIN before loading the Node handler");
export default createNodeHandler(app,{origin});
`;
    files["src/main.ts"]=`import {createNodeServer} from "@rivunex/server/node";
import app from "./app.js";

const port=Number(process.env.PORT??3000);
if(!Number.isInteger(port)||port<1||port>65535)throw Error("Invalid PORT");
createNodeServer(app,{origin:process.env.SITE_ORIGIN??"http://localhost:"+port})
  .listen(port,"127.0.0.1",()=>console.log("Listening on http://localhost:"+port));
`;
  }
  files["package.json"]=json({name,version:"0.0.0",private:true,type:"module",engines:{node:">=22.13"},scripts,dependencies,devDependencies});
  files["tsconfig.json"]=json({compilerOptions:{target:"ES2022",module:web?"ESNext":"NodeNext",moduleResolution:web?"Bundler":"NodeNext",strict:true,noEmit:true,skipLibCheck:true,types:web?[]:["node"],...(web?{jsx:"react-jsx",jsxImportSource:"@rivunex/compiler"}:{})},include:["src/**/*"]});
  if(!web)files["tsconfig.build.json"]=json({extends:"./tsconfig.json",compilerOptions:{noEmit:false,outDir:"build",rootDir:"src"}});
  files[".gitignore"]="node_modules/\ndist/\nbuild/\n.env\n.env.*\n!.env.example\n";
  if(!web)files[".env.example"]=template==="ssg"?"SITE_ORIGIN=https://example.com\n":"PORT=3000\nSITE_ORIGIN=http://localhost:3000\n";
  files["README.md"]="# "+name+"\n\nRivunex "+template+" starter (experimental).\n\nThis starter targets the Rivunex developer-preview candidate at version "+version+"; use verified release tarballs or the official npm packages once publication is confirmed. Do not install unverified packages claiming these names.\n\n"+(web?"Run npm run dev for development, npm run typecheck for semantic checking and npm run build for a static browser bundle.\n":template==="ssg"?"Set SITE_ORIGIN in your process environment and run npm run build. The static output directory must not exist; choose another via node build/main.js /path/to/new-output.\n":"Run npm run build then npm run serve. The server binds loopback only. Set PORT and SITE_ORIGIN in your process environment. For an existing Node HTTP host, set SITE_ORIGIN and use the default export of build/handler.js with an unconsumed request stream. For a compatible Fetch host, use the default export of build/app.js. Only build/main.js opens a listener. This is a demo, not a production authentication or database implementation.\n")+"\nThe .env.example file is documentation only; environment files are not automatically loaded.\n";
  return Object.freeze(files);
}
