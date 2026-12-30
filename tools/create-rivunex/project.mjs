import {readFileSync} from "node:fs";
import {apiIndex, starter} from "./snapshot.mjs";
import {context, version} from "./reference.mjs";

export const assistants = ["codex", "claude", "chatgpt", "cursor", "copilot"];
const source = name => readFileSync(new URL(name, import.meta.url), "utf8");
const snapshot = "export const starter = " + JSON.stringify(starter, null, 2)
  + ";\nexport const apiIndex = " + JSON.stringify(apiIndex) + ";\n";
const guidance = `# Working in this Rivunex project

Read rivunex-context.md for the Web ${version} reference, examples and public exports. Check the actual app's package.json, lockfile, TSX entry and installed declarations first. Preserve team conventions and unrelated edits.

- Use callable signals, computed values and Rivunex DOM mounting. Keep the Rivunex Vite plugin and jsxImportSource. Do not switch frameworks or introduce React hooks.
- Use accessible HTML, labeled controls, explicit empty and error states, and keyboard interaction. Keep secrets and privileged actions on the server.
- If available, use rivunex_search and rivunex_reference for API examples. No model integration is required to write this app.
- Run the project's verification script if present, otherwise the relevant typecheck, test and production build scripts. Exercise the main interaction and one boundary case in the browser. Report actual results and checks you could not run.
`;
const skill = `---
name: rivunex
description: Build, debug or review a Rivunex Web TypeScript app. Use for TSX components, signals, Vite configuration, state, forms and build failures.
---

${guidance}
Start with one user-visible behavior and an acceptance test. Read the relevant section of the local reference before writing code. A component runs setup once. Read signals inside JSX or computed callbacks so they stay live. Verify the smallest change before expanding it. Resolve the earliest compiler diagnostic and rerun the failing check. In mixed projects, change only the Rivunex portion.
`;

// Small adapters let coding assistants enter through their native project files.
// Every selected tool gets the same portable, offline reference.
export function instructionFiles(selected = assistants) {
  const files = {"rivunex-context.md": context};
  if (selected.includes("codex")) {
    files["AGENTS.md"] = guidance;
    files[".agents/skills/rivunex/SKILL.md"] = skill;
  }
  if (selected.includes("claude")) {
    files["CLAUDE.md"] = selected.includes("codex")
      ? "@AGENTS.md\n\nRead rivunex-context.md for this project's framework examples and import paths.\n"
      : guidance;
    files[".claude/skills/rivunex/SKILL.md"] = skill;
  }
  if (selected.includes("cursor")) {
    files[".cursor/rules/rivunex.mdc"] = "---\ndescription: Rivunex TypeScript conventions\nglobs: \"**/*.{ts,tsx}\"\nalwaysApply: false\n---\n\n" + guidance;
  }
  if (selected.includes("copilot")) files[".github/copilot-instructions.md"] = guidance;
  return files;
}

const readme = `# Rivunex web app

Use Node.js 24 or Node.js 22.13+ on the 22.x line. Run npm install, then npm run dev. Open the local URL, click Increment twice and check that Reset returns the count to zero. Edit main.tsx to start building. Commit the new package-lock.json and use npm ci on subsequent installs.

Run npm run build and npm run preview to check the compiled app. Deploy only dist/.

[Rivunex documentation](https://www.rivunex.org/docs/getting-started/)
`;
const aiReadme = `
## Build with your coding assistant

Open this folder in the assistant you configured. Start a new session after adding guidance. For ChatGPT, upload rivunex-context.md and the source files you want to change to a Project. Share only files you intend the service to see. The starter never calls an AI provider.

> Replace the counter with a searchable pet directory. Use three fictional pets, show sample IDs, handle missing results and add a Clear button. Run npm run verify and check search and reset in the browser.

Run npm run verify for a static framework check, typecheck and production build. Read any warnings and check the actual user flow as well.

For local MCP over stdio, configure your assistant with the command node and the absolute path to tools/mcp.mjs as its argument. The server exposes rivunex_search and rivunex_reference. It uses a bundled snapshot, with no network, project inspection or shell tools. This is optional. The assistant launches it.
`;

export function projectFiles(selected = []) {
  const pkg = JSON.parse(starter["package.json"]);
  const files = {...starter, "README.md": readme};
  if (selected.length) {
    pkg.scripts.verify = "node tools/check.mjs && npm run build";
    Object.assign(files, instructionFiles(selected), {
      "tools/check.mjs": source("check.mjs"),
      "tools/mcp.mjs": source("mcp.mjs"),
      "tools/reference.mjs": source("reference.mjs"),
      "tools/snapshot.mjs": snapshot,
      "README.md": readme + aiReadme
    });
    files["package.json"] = JSON.stringify(pkg, null, 2) + "\n";
  }
  return files;
}

// Explicit allowlist keeps local files and build output out of the download.
export function toolFiles() {
  const names = ["cli.mjs", "check.mjs", "mcp.mjs", "reference.mjs", "project.mjs", "package.json", "README.md"];
  return {...Object.fromEntries(names.map(name => [name, source(name)])), "snapshot.mjs": snapshot};
}
