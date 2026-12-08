# @rivunex/renderer

Platform-independent host operations and direct reactive bindings. Host node and container types are generic; no runtime virtual tree is built. `mountText`, `bindProperty` and `bindEvent` bind individual host operations to a component owner. Hosts are responsible for insertion semantics, safe property handling and event translation. Tests use an in-memory host; actual DOM, server and native renderers are not included yet. Text mounting owns removal; property and event bindings do not own their host node. Dispose the owner to release bindings.
