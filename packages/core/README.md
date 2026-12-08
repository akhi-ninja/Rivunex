# @rivunex/core

Platform-neutral synchronous component setup and ownership. `component` preserves a typed setup function; `instantiate` executes setup once and returns its output, owner and disposer. Context values inherit from explicit or current component owners; `provide`, `inject` and `onDispose` are synchronous setup APIs. Props are read-only by convention; reactive props can be supplied as signals. No DOM, JSX compiler, async component context, mount hooks or error boundaries yet. Owners must be disposed when a component or request ends.
