# Experimental Android native host

Kotlin Android library, API 26+, using native LinearLayout, TextView, Button and EditText controls and the Rhino JVM JavaScript engine in interpreted mode. No WebView, React Native or browser rendering. The engine is a new optional Android dependency, not an npm/core runtime dependency. The selected AGP 8.7.3, Kotlin 2.0.21 and Rhino 1.8.0 versions are initial pins; compilation and dependency/security compatibility must be verified on an Android SDK host before release.

The main-thread host exposes the same version-1 numeric handle contract as iOS. It implements creation, insertion/removal, property updates, listener disposal, explicit close and a subset of layout/accessibility/input behavior. Programmatic input changes suppress change callbacks. Only trusted bundled scripts may run; safe standard objects are not a security sandbox. No arbitrary Java reflection bridge, filesystem or network APIs are deliberately exposed.

From the repo root build the TypeScript example:

```sh
npm ci --ignore-scripts
npm run build
npm run build:android-example
```

The Vite IIFE bundle targets ES2015, then the example build applies a TypeScript ES5 downlevel pass with iterable support to the final JavaScript chunks. This is syntax lowering, not a guarantee of Rhino runtime API compatibility. The host installs a minimal globalThis/Object.hasOwn compatibility shim. Actual execution of the full bundle on Rhino is unverified. Native tests exercise direct bridge scripts, not the bundled framework.

Open native/android in Android Studio with JDK 17, SDK 35 and a compatible Gradle 8.9 installation (no wrapper committed). Build :host:assembleDebug, then run :host:connectedDebugAndroidTest with an emulator or device. In a separate Android app, add the host library, copy examples/native-android/dist/app.js into the app assets, and retain NativeHost(root) on the main thread. Example Activity setup:

```kotlin
val root = LinearLayout(this)
setContentView(root)
val host = NativeHost(root)
host.evaluate(assets.open("app.js").bufferedReader().use { it.readText() })
// Retain host as an Activity field; close it in onDestroy.
```

No complete APK project, wrapper, signing, simulator/emulator verification, inherited dark theme, wrapping layout, width constraint implementation, native navigation or device APIs yet. The theme property currently changes container background only. Test labels use View.tag; native accessibility semantics need device testing. Linux Node CI builds the JavaScript example only, not Kotlin or Android instrumentation tests. Treat this as an experimental adapter pending native build and runtime validation.

## Emulator verification

The Native SDK integration workflow builds the current TypeScript counter, copies it into androidTest assets, compiles the library and test APK with JDK 17/Gradle 8.9, and runs instrumentation on an API 35 emulator. The bundled-app test checks actual Android views, reactive button updates and disposal. For local runs create host/src/androidTest/assets under native/android and copy the generated examples/native-android/dist/app.js there before running connectedDebugAndroidTest. Missing generated bundle fails the test. The workflow is new; successful native compilation, full bundle compatibility and emulator execution remain unverified until CI evidence is available. The test APK is not a distributable application.
