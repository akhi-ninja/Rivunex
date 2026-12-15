// Runs in the isolated consumer. No imports from the monorepo or the server framework.
import {build} from "vite";
import * as server from "@rivunex/runtime-server";
import {planner} from "./view.mjs";
import {writeFile} from "node:fs/promises";
const html=server.renderHydratable(planner(server).page,{});
await writeFile("schedule.html",'<!doctype html><html lang="en"><meta charset="utf-8"><title>Schedule</title><div id="app">'+html+'</div><script type="module" src="/client.mjs"></script></html>');
await writeFile("cart.html",'<!doctype html><html lang="en"><meta charset="utf-8"><title>Basket</title><main></main><script type="module" src="/cart.mjs"></script></html>');
await build({configFile:false,build:{target:"es2022",outDir:"pilot",rollupOptions:{
  input:["cart.html","schedule.html"]
}}});
