import {readFile} from "node:fs/promises";
import {strToU8,zipSync} from "fflate";

// Explicit list prevents local build output, dependencies or .env files entering the ZIP.
const names=["index.html","main.tsx","vite.config.mjs","tsconfig.json","package.json","README.md",".gitignore"];
export const files=Object.fromEntries(await Promise.all(names.map(async name=>[
  name,await readFile(new URL("../examples/web-quickstart/"+name,import.meta.url),"utf8")
])));
const app=JSON.parse(files["package.json"]);
const specs=deps=>Object.entries(deps).map(([name,version])=>name+"@"+version).join(" ");
export const install="npm install --save-exact "+specs(app.dependencies);
const tools="npm install --save-dev --save-exact "+specs(app.devDependencies);
const scripts=Object.entries(app.scripts).map(([key,value])=>'"scripts.'+key+'='+value+'"').join(" ");
export const starterPath="rivunex-starter.zip";
export function starterArchive(){
  const contents=Object.fromEntries(Object.entries(files).map(([name,data])=>["rivunex-starter/"+name,strToU8(data)]));
  return zipSync(contents,{mtime:new Date(2026,11,16)});
}

export const quickStart=[
  ["h","Quick start with npm"],
  ["p","Use Node.js 24 with npm or Node.js 22.x from 22.13 onward. Download the starter and unzip it. Open a terminal inside rivunex-starter, where package.json lives."],
  ["download","Download starter ZIP","/"+starterPath],
  ["code","npm install\nnpm run dev","Terminal"],
  ["p","Open the Local URL printed by Vite, usually http://localhost:5173/. Click Increment twice to see Count: 2. Reset returns the count to zero. Change the heading in main.tsx and save to see your edit."],
  ["url","Build with AI using project instructions, examples and local docs","/build-with-ai/"],
  ["h","Build and preview"],
  ["p","Stop the dev server with Ctrl+C. Run these commands in the same folder."],
  ["code","npm run build\nnpm run preview","Terminal"],
  ["p","The build checks TypeScript, then writes HTML and JavaScript to dist/. Open the preview URL printed by Vite and try the counter again. Deploy the contents of dist/ to a static host. The preview server is for local testing."],
  ["h","Start from an empty folder instead"],
  ["p","If you downloaded the starter, you already have everything below. To set it up yourself, create a project and install the web runtime and build tools from the public npm registry."],
  ["code","mkdir my-app\ncd my-app\nnpm init -y\n"+install+"\n"+tools+"\nnpm pkg set private=true --json\nnpm pkg set type=module "+scripts,"Terminal"],
  ["h","Create the four project files"],
  ["p","Save all four beside package.json. The HTML page provides the element where Rivunex mounts the app."],
  ["code",files["index.html"].trimEnd(),"index.html"],
  ["p","The component creates one signal. Reading count() connects the displayed number to the signal. The two buttons update its value."],
  ["code",files["main.tsx"].trimEnd(),"main.tsx"],
  ["p","Register the Rivunex plugin so Vite can compile TSX into DOM instructions."],
  ["code",files["vite.config.mjs"].trimEnd(),"vite.config.mjs"],
  ["p","TypeScript checks TSX against the Rivunex compiler. The react-jsx setting selects TypeScript’s JSX mode. You do not need React."],
  ["code",files["tsconfig.json"].trimEnd(),"tsconfig.json"],
  ["p","Run npm run dev, test the counter, then follow Build and preview above. Commit package-lock.json so another machine can reproduce the install with npm ci."],
  ["h","Add Rivunex to an existing Vite app"],
  ["p","If you already use TypeScript and Vite 7 or 8, keep your current scripts and Vite version. Install the packages below and merge the plugin and JSX settings into your configuration. Use an entry file that ends in .tsx."],
  ["code",install+"\nnpm install --save-dev --save-exact "+specs(Object.fromEntries(Object.entries(app.devDependencies).filter(([name])=>name.startsWith("@rivunex/")))),"Terminal"],
  ["h","Troubleshooting"],
  ["p","If npm cannot find a script, check you are in the folder with package.json. For JSX errors, confirm the file ends in .tsx and jsxImportSource is @rivunex/compiler. Restart Vite after a configuration change."],
  ["code","node --version\nnpm ls @rivunex/core @rivunex/runtime-dom @rivunex/vite @rivunex/compiler","Check the installed versions"],
  ["url","Explore the ten stable web packages","/docs/packages/"],
  ["url","Upgrade an existing Rivunex project","/docs/releases/"]
];
