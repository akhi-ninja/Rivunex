// In the checkout, use the canonical web example and stable public API baseline.
// The standalone download replaces this module with the same serialized values.
import {readFileSync} from "node:fs";
import api from "../../compatibility/web-1.0.json" with {type:"json"};

const names = ["package.json", "index.html", "tsconfig.json", "main.tsx", "vite.config.mjs", ".gitignore"];
export const starter = Object.fromEntries(names.map(name => [
  name, readFileSync(new URL("../../examples/web-quickstart/" + name, import.meta.url), "utf8")
]));
export const apiIndex = Object.entries(api).filter(([, entry]) => entry.runtime.length)
  .map(([path, entry]) => path + " → " + entry.runtime.map(name => name.split(":")[0]).join(", ")).join("\n");
