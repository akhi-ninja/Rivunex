# @rivunex/core

Platform-neutral synchronous component setup and ownership. `component` preserves a typed setup function; `instantiate` executes setup once and returns its output, owner and disposer. Context values inherit from explicit or current component owners; `provide`, `inject` and `onDispose` are synchronous setup APIs. Props are read-only by convention; reactive props can be supplied as signals. The DOM renderer and TSX compiler are separate packages. Context is synchronous. Owners must be disposed when a component or request ends.

## Client lifecycle

Register `onMount` during synchronous component setup. Hooks run in registration order after the renderer attaches the component’s own output. Later siblings may still be mounting. Hook reads are untracked and have access to inherited context. Return a synchronous cleanup function or use `onDispose`. Cleanup runs once in reverse registration order. Use a separate effect for reactive work.

Server rendering never runs mount hooks. Custom client renderers call `instance.commitMount()` after attaching output and dispose the instance if attachment or a hook throws. Calling it again or after disposal has no effect.
