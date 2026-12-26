import {fileURLToPath} from "node:url";
import {defineConfig} from "vite";
import {runtimeBoundaries} from "@rivunex/vite";

export default defineConfig({
  root:fileURLToPath(new URL(".",import.meta.url)),
  plugins:[runtimeBoundaries()],
  build:{target:"es2022"}
});
