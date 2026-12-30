# Create Rivunex · developer preview

Use Node.js 24 (or 22.13+ on the 22.x line). From the source checkout, use this folder as your working directory. The downloadable tools work offline with Node. **This CLI is private and has no npm release.** No model account, SDK, provider key or local registration is required for scaffolding, guidance or the docs server. Your coding assistant and package installation have their own requirements.

## A new application

```sh
node cli.mjs my-app --ai
cd my-app
npm install
npm run verify
npm run dev
```

Use a new or empty directory. Omit `--ai` for an ordinary starter. Add `--for codex,claude` to generate only these integrations. The default is all five. Open the generated app in your assistant and start a new session.

> Add a quantity selector with a minimum of 0 and a maximum of 10. Show the total at $12 per item. Disable each button at its limit, keep Reset and test the boundaries.

## An existing Rivunex app

Run from the tools directory, substituting the path of the app that declares Rivunex web dependencies. Use the app folder within a monorepo.

```sh
node cli.mjs --init-ai ../my-app --dry-run
node cli.mjs --init-ai ../my-app
node cli.mjs --check ../my-app
```

The first command previews the exact file list. The second adds missing guidance only. It preserves existing instructions, source, scripts and dependencies. Review any entries reported as Keep and merge changes manually. Running it again will never refresh existing files silently. Use `node cli.mjs --context` to view the bundled guide. Existing apps use their own build and test commands. This workflow does not migrate React or change runtime versions.

| Selection | Files and use |
| --- | --- |
| codex | AGENTS.md and .agents/skills/rivunex/SKILL.md |
| claude | CLAUDE.md and .claude/skills/rivunex/SKILL.md |
| chatgpt | Add rivunex-context.md and current source files to a ChatGPT Project. Omit secrets and private data. |
| cursor | .cursor/rules/rivunex.mdc for TypeScript files |
| copilot | .github/copilot-instructions.md |

Every selection includes the same Rivunex Web 1.0.0 guide. The assistant may need project instructions enabled. Use the installed declarations if the project differs from the guide. These files provide context, with no guarantee that every assistant will follow every instruction.

## Reference lookup over MCP

In an MCP client supporting local stdio, configure the command `node` and the absolute path of `mcp.mjs` as the single argument. In the AI starter the file is in `tools/`. The CLI also supports `node cli.mjs --mcp`. The client starts the server. It waits for JSON-RPC over stdin and writes responses to stdout. It never needs a server port, source uploads, credentials or a shell tool.

For a client using an mcpServers object, adjust the path in this example. No client settings are changed automatically.

```json
{
  "mcpServers": {
    "rivunex": {
      "command": "node",
      "args": ["/absolute/path/to/tools/mcp.mjs"]
    }
  }
}
```

Ask your assistant to call `rivunex_search` with `{"query":"forms"}`, then `rivunex_reference` with `{"id":"forms"}` for a runnable pet lookup. Use `exports` to check import paths. The bundled data comes from the stable web API baseline and the quickstart example at build time. This is a documentation server, separate from the experimental MCP client in the framework repository.

## Checks and limits

The checker targets the TypeScript + Vite web starter. It reviews manifests, configuration and static imports without running the inspected app. Without TypeScript alongside the checker, it reports a limited scan. Complex configs, dynamic imports, custom layouts and hybrid apps still need human review. Treat warnings as guidance. The check has file and directory limits. The generated AI starter's `npm run verify` also runs its TypeScript and Vite build.

[Getting started](https://www.rivunex.org/docs/getting-started/) · [Source](https://github.com/akhi-ninja/Rivunex)
