import {readFile,readdir,access} from "node:fs/promises";
import {resolve,join} from "node:path";
import {pathToFileURL,fileURLToPath} from "node:url";
import ts from "typescript";

const json = async path => JSON.parse(await readFile(path,"utf8"));
const sorted = values => [...values].sort();

export function compareSurface(previous,current) {
  const issues=[];
  if(!Object.keys(previous).length) throw Error("Empty API baseline");
  for(const [name,entry] of Object.entries(previous)){
    if(!Object.hasOwn(current,name)){
      issues.push("Missing entry point: "+name);
      continue;
    }
    const next=current[name];
    if(entry.kind!==next.kind) issues.push("Changed entry point kind: "+name);
    for(const group of ["types","declarations","runtime"]){
      for(const member of entry[group]??[]){
        if(!next[group]?.includes(member))issues.push(name+" missing "+group+" export: "+member);
      }
    }
  }
  return issues;
}

export async function collectSurface(root){
  const dir=join(root,"node_modules/@rivunex");
  const surface={},files=new Map();
  for(const name of sorted(await readdir(dir))){
    const base=join(dir,name);
    const pkg=await json(join(base,"package.json"));
    if(pkg.name!=="@rivunex/"+name) throw Error("Unexpected package: "+name);
    for(const [bin,path] of Object.entries(pkg.bin??{})){
      await access(join(base,path));
      surface[pkg.name+"#"+bin]={kind:"bin"};
    }
    for(const [sub,entry] of Object.entries(pkg.exports)){
      const id=pkg.name+sub.slice(1);
      await access(fileURLToPath(import.meta.resolve(id)));
      if(typeof entry==="string"){
        surface[id]={kind:"asset"};
        continue;
      }
      const mod=await import(id);
      surface[id]={kind:"module",runtime:sorted(Object.keys(mod).map(key=>key+":"+typeof mod[key]))};
      files.set(id,join(base,entry.types));
    }
  }
  const config={target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.NodeNext,skipLibCheck:true,noEmit:true};
  const program=ts.createProgram([...new Set(files.values())],config);
  const checker=program.getTypeChecker();
  for(const [id,path] of files){
    const file=program.getSourceFile(path);
    const symbol=file && checker.getSymbolAtLocation(file);
    if(!symbol) throw Error("Missing declaration module: "+id);
    const exports=checker.getExportsOfModule(symbol);
    surface[id].declarations=sorted(exports.map(item=>item.name));
    surface[id].types=sorted(exports.filter(item=>{
      const actual=item.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(item) : item;
      return actual.flags & (ts.SymbolFlags.Type|ts.SymbolFlags.Namespace);
    }).map(item=>item.name));
  }
  return surface;
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const [mode,path]=process.argv.slice(2);
  const current=await collectSurface(process.cwd());
  if(mode==="--snapshot"){
    console.log(JSON.stringify(current,null,2));
  }else if(mode==="--check" && path){
    const baseline=await json(path);
    const issues=compareSurface(baseline,current);
    if(issues.length)throw Error(issues.join("\n"));
    console.log("Verified",Object.keys(baseline).length,"baseline entry points against",Object.keys(current).length,"current entries");
  }else throw Error("Expected --snapshot or --check BASELINE");
}
