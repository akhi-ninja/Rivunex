import {generateStaticSite} from "@rivunex/ssg";
import {writeStaticSite} from "@rivunex/ssg/node";
import {element,text} from "@rivunex/runtime-server";
import {resolve} from "node:path";
const result=await generateStaticSite({origin:"https://example.com",defaults:{siteName:"Rivunex example"},pages:[{path:"/",meta:{title:"Home"},render:()=>element("main",{},[element("h1",{},[text("Rivunex static site")]),element("a",{attrs:{href:"/about"}},[text("About")])])},{path:"/about",meta:{title:"About"},render:()=>element("main",{},[element("h1",{},[text("About Rivunex")])])}]});
await writeStaticSite(result,resolve(process.argv[2]??"examples/static-site/dist"));
console.log("Generated",result.pageCount,"pages");
