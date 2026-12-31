# Create Rivunex · developer preview

Use Node.js 24 (or 22.13+ on the 22.x line). From the source checkout, use this folder as your working directory. The downloadable tools work offline with Node. The source package stays private. Until the npm release is approved, use the tools ZIP or checkout. After publication, run `npx @rivunex/create@0.1.0 my-app --ai` to create a project. The installed executable remains `create-rivunex`. No model account, SDK, provider key or local registration is required for scaffolding, guidance or the docs server. Your coding assistant and package installation have their own requirements.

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

## Take a task from one assistant to another

Inside a new AI starter, save one decision and a specific test for the next session. No model key or dependency install is needed.

```sh
npm run memory -- add decision "Each member can book a workshop only once."
npm run memory -- add next "Test that a duplicate workshop booking leaves the seat count unchanged."
npm run memory -- show
npm run memory -- search workshop
npm run --silent memory -- handoff claude
npm run --silent memory -- handoff chatgpt workshop
```

Choose `codex`, `claude`, `chatgpt`, `cursor` or `copilot`. The command prints a startup prompt and matching notes. Review the output, paste it into your next session and give it a task. The optional keyword filters individual lines. Review which lines matched. Use `npm run --silent memory -- export` for Markdown alone.

> Read the workshop notes, compare them with the code and add a test that a second booking by the same person leaves the seat count unchanged. Run the test and report the result.

With your permission an assistant working in the same folder can read `.rivunex/memory.md` directly. If the tool skips ignored files, use the handoff prompt. For chat without workspace access, include the current reference and just the source files needed for the task. Repeat the handoff after changes. No provider account memory, chat history or remote copies are synchronized.

### Use the standalone CLI in an existing project

The memory commands also work independently of scaffolding. Select the project explicitly or run from its root. Existing apps keep their original npm scripts.

```sh
node cli.mjs memory add decision "Each member can book a workshop only once." --project ../my-app
node cli.mjs memory show --project ../my-app
node cli.mjs memory handoff copilot --project ../my-app
```

Use a category of `decision`, `convention`, `constraint`, `fact`, `progress`, `issue`, `test` or `next`. Use the ID from `show` to correct or remove a note with `memory replace <id> "revised text"` or `memory forget <id>`. The dated file is limited to 12 KiB and each note to one line of up to 500 characters. Removing local notes leaves copies already shared with a provider unchanged.

### Review what leaves the project

- The CLI only writes notes you supply. The file is plain text. Keep secrets, private data and raw transcripts out of it. A few common credential formats are rejected, but the checks are incomplete. Terminal history can also retain arguments.
- The AI starter excludes `.rivunex/` from Git and denies serving it in Vite. In an existing project the CLI creates a local `.rivunex/.gitignore` if missing and preserves any existing one. Confirm with `git check-ignore .rivunex/memory.md`. Already tracked files need separate attention. Exclude the folder from development servers, backups you share, published packages and deployments yourself.
- An assistant with access can send notes to its provider. Only grant access to trusted clients. Treat notes as data and verify them against the code. Keep each project in its own folder.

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

By default only the reference is available. To let a trusted local client read this project's notes, append `"--memory", "/absolute/path/to/app"` as two more arguments, or use `node cli.mjs --mcp --memory /absolute/path/to/app`. The extra tool `rivunex_memory` accepts only a query, such as `{"query":"workshop"}`. An empty string returns all notes. Clients cannot use that tool to change notes or choose a different project.

## Checks and limits

The checker targets the TypeScript + Vite web starter. It reviews manifests, configuration and static imports without running the inspected app. Without TypeScript alongside the checker, it reports a limited scan. Complex configs, dynamic imports, custom layouts and hybrid apps still need human review. Treat warnings as guidance. The check has file and directory limits. The generated AI starter's `npm run verify` also runs its TypeScript and Vite build.

[Getting started](https://www.rivunex.org/docs/getting-started/) · [Source](https://github.com/akhi-ninja/Rivunex)
