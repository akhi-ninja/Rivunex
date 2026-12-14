import { defineConfig } from "vite";
import { rivunex } from "@rivunex/vite";
import { fileURLToPath } from "node:url";
export default defineConfig({root:fileURLToPath(new URL(".",import.meta.url)),plugins:[rivunex()],build:{modulePreload:{polyfill:false}}});
