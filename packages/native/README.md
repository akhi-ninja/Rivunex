# @rivunex/native

Experimental platform-neutral native rendering contract. No WebView, DOM, React Native or virtual DOM is used by this package. Experimental hosts are available in native/ios (UIKit/JavaScriptCore) and native/android (Android Views/Rhino); native SDK validation is pending.

A NativeHost supplies protocolVersion 1, platform, opaque view handles, create/set/insert/remove/destroy/listen operations. Mount instructions use existing Rivunex component ownership and reactive effects to update individual properties and release listeners and views. The caller owns the root handle. Host operations are synchronous from JavaScript's perspective; actual platform adapters must guarantee UI-thread ordering and implement native resource lifecycle correctly. A host operation should either succeed or throw without partial mutation. Events must be delivered on the JavaScript runtime thread. Property names and finite primitive values are checked, but platform-specific value semantics are the adapter's responsibility. The host is trusted code, not a sandbox.

```ts
import {mountNative} from "@rivunex/native";
import {createNativeUI} from "@rivunex/native/ui";
import {signal} from "@rivunex/core";
const ui=createNativeUI<MyHandle>();
const stop=mountNative(host,root,()=>{
  const count=signal(0);
  return ui.Stack({children:[
    ui.Text({value:()=>String(count())}),
    ui.Button({label:"Increment",onPress:()=>count.update(n=>n+1)})
  ]});
},{});
```

The UI adapter maps the seven existing universal UI contracts onto view/text/button/input kinds, semantic layout properties, input labels, disabled state and explicit reactive readers. Host adapters must implement layout, theme inheritance, accessibility semantics, keyboard behavior, secure text fields and controlled input handling. Submit/reset button semantics are rejected rather than silently emulated. No native compiler target, asynchronous bridge transport, native navigation, device APIs, app packaging, conditional/keyed native list helpers or on-device tests yet. Tests use an in-memory fake host, not an emulator. Native architecture is independent of the existing web runtime; no changes to web rendering behavior.
