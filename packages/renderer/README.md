# @rivunex/renderer

[Web 1.0.0 on npm](https://www.npmjs.com/package/@rivunex/renderer/v/1.0.0) · [Quick start](https://rivunex-akhininjas-projects.vercel.app/docs/getting-started/) · [Guide](https://rivunex-akhininjas-projects.vercel.app/docs/components/)

```sh
npm install @rivunex/renderer@1.0.0
```

Platform-independent host operations and direct reactive bindings. Host node and container types are generic; no runtime virtual tree is built. `mountText`, `bindProperty` and `bindEvent` bind individual host operations to a component owner. Hosts are responsible for insertion semantics, safe property handling and event translation. Tests use an in-memory host; actual DOM, server and native renderers are not included yet. Text mounting owns removal; property and event bindings do not own their host node. Dispose the owner to release bindings.
