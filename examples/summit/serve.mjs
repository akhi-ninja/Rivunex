import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import handler from "./dist/api/schedule.js";

export function createPlannerServer() {
  const assets = new Map();
  for (const [path, type] of [["/style.css", "text/css"], ["/client.js", "text/javascript"]]) {
    assets.set(path, { type, body: readFileSync(new URL("./dist/public" + path, import.meta.url)) });
  }
  return createServer((req, res) => {
    const asset = assets.get(req.url.split("?")[0]);
    if (!asset || !["GET", "HEAD"].includes(req.method)) return handler(req, res);
    res.writeHead(200, { "Content-Type": asset.type + "; charset=utf-8" });
    res.end(asset.body);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createPlannerServer().listen(3000, "127.0.0.1", () => console.log("http://127.0.0.1:3000"));
}
