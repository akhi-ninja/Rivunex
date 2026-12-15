import {createServer} from "node:http";
import {once} from "node:events";
import {readFile,readdir} from "node:fs/promises";
import {join,extname} from "node:path";
import {pathToFileURL} from "node:url";
import {gzipSync} from "node:zlib";

export async function serve(dir){
  // Import from the temporary consumer so SSR resolves the exact packaged renderer.
  const {schedule}=await import(pathToFileURL(join(dir,"..","response.mjs")).href);
  const types={".js":"text/javascript",".css":"text/css",".html":"text/html"};
  const files=new Map();
  let gzipBytes=0;
  for(const path of await readdir(dir,{recursive:true})){
    const type=types[extname(path)];
    if(!type)continue;
    const body=await readFile(join(dir,path));
    const route="/"+path.replaceAll("\\","/").replace(/index\.html$/,"");
    files.set(route,{type,body});
    if(type==="text/javascript"&&!/^\/(before|candidate|rollback)\//.test(route)){
      gzipBytes+=gzipSync(body).length;
    }
  }
  const server=createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,"http://localhost");
      if(url.pathname==="/schedule"||url.pathname==="/api/schedule"){
        const response=schedule({url});
        res.writeHead(response.status,Object.fromEntries(response.headers));
        return res.end(await response.text());
      }
      const asset=files.get(["/cart","/review"].includes(url.pathname)?"/cart.html":url.pathname);
      if(!asset)return res.writeHead(404).end();
      res.writeHead(200,{"content-type":asset.type+"; charset=utf-8"});
      res.end(asset.body);
    }catch(error){
      console.error(error);
      res.writeHead(500).end();
    }
  });
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  return {server,origin:"http://127.0.0.1:"+server.address().port,gzipBytes};
}
