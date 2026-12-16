# Rivunex web starter

This counter uses the public Rivunex 1.0.0 packages, TypeScript and Vite. Use Node.js 24 with npm or Node.js 22.x from 22.13 onward. If you are browsing the framework repository, [download the starter ZIP](https://rivunex-akhininjas-projects.vercel.app/rivunex-starter.zip) and extract it outside the repository.

## Run locally

Open a terminal in the extracted directory with `package.json`.

```sh
npm install
npm run dev
```

Open the local URL Vite prints. Click **Increment** twice and **Reset**. Edit the heading in `main.tsx` and save. The signal stores the number while the component is mounted.

## Build for production

Stop the dev server with Ctrl+C, then run both commands.

```sh
npm run build
npm run preview
```

Open the preview URL to test the compiled app. Deploy the contents of `dist/` to a static host. Save the generated `package-lock.json` in version control and use `npm ci` for later installs.

[Getting started](https://rivunex-akhininjas-projects.vercel.app/docs/getting-started/) · [Components](https://rivunex-akhininjas-projects.vercel.app/docs/components/) · [State](https://rivunex-akhininjas-projects.vercel.app/docs/state/)
