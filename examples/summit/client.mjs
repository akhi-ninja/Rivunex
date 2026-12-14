import * as hydration from "@rivunex/hydration";
import {planner} from "./view.mjs";

const key="rivunex.summit.2027";
const app=planner(hydration,ids=>localStorage.setItem(key,JSON.stringify(ids)));
hydration.hydrate(document.getElementById("app"),app.page,{});
try{app.restore(JSON.parse(localStorage.getItem(key)??"[]"));}
catch{/* The schedule also works with browser storage disabled. */}
