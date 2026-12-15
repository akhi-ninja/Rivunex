import {createServer} from "@rivunex/server";
import {createNodeHandler} from "@rivunex/server/node";
import {schedule} from "./response.mjs";

const app=createServer({routes:["/","/api/schedule"].map(path=>({method:"GET",path,handler:schedule}))});
export default createNodeHandler(app,{origin:process.env.VERCEL_URL?"https://"+process.env.VERCEL_URL:"http://localhost"});
