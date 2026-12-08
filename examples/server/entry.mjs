import {createServer,json,pageHandler} from "@rivunex/server";
import {createNodeServer} from "@rivunex/server/node";
import {element,text} from "@rivunex/runtime-server";
const app=createServer({routes:[{method:"GET",path:"/api/health",handler:()=>json({ok:true})},{method:"GET",path:"/",handler:pageHandler(()=>({mount:element("h1",{},[text("Rivunex server")]),meta:{title:"Rivunex server"}}))}]});
createNodeServer(app,{origin:"http://localhost:3000"}).listen(3000,"127.0.0.1",()=>console.log("http://localhost:3000"));
