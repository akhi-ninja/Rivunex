# Rivunex Summit

[Try the planner](https://rivunex-summit.vercel.app/). This fictional event demonstrates a server-rendered schedule with six talks. Expand a talk to read its description, filter by track, save two talks and reload. Choose Saved to export your selection to a calendar.

## Run locally

From the repository root with Node 22.12+ and npm, run

```sh
npm ci
npm run build
npm run test:summit
node examples/summit/serve.mjs
```

Visit http://127.0.0.1:3000. Rebuild with `npm run test:summit` and restart the server after edits.

## How it works

- `server.mjs` exposes the Rivunex Node handler. The shared `response.mjs` creates a fresh planner for each page request and serves the JSON and calendar endpoints. The full schedule is readable without JavaScript.
- `view.mjs` shares the same markup and signal bindings between rendering and hydration. After hydration, `client.mjs` restores known IDs from local storage. Choices stay in this browser. If storage is blocked, choices last until reload.
- [JSON schedule](https://rivunex-summit.vercel.app/api/schedule?format=json) returns all sessions in New York time.
- [Calendar example](https://rivunex-summit.vercel.app/api/schedule?format=ics&ids=signals,deploy) sends selected IDs in the URL and returns events in schedule order. Empty, duplicate or unknown IDs return HTTP 400. The UTC conversion assumes May 14, 2027 in EDT. Update the date and offset together if adapting the schedule.

## Deploy separately on Vercel

Build with `npm run test:summit` and deploy only `examples/summit/dist` as the project root. The generated configuration serves static assets from `public` and rewrites the homepage to the bundled Node function at `/api/schedule`. Use a separate project from the documentation site. No database or application secrets are required. The live example was deployed manually and does not update on merge.
