# Rivunex Native

**1.0 development preview** · [Mobile guide](https://www.rivunex.org/docs/native/) · [Web compatibility policy](https://www.rivunex.org/docs/releases/)

The TypeScript runtime renders native controls through Swift/UIKit/JavaScriptCore on iOS and Kotlin/Android Views/Rhino on Android. The local preview archive contains the JavaScript API and type declarations. Build the hosts separately from the Rivunex repository. Native APIs remain experimental and outside Web 1.0 compatibility commitments.

## Mount a screen

```ts
import { mountNative, type NativeHost } from "@rivunex/native";
import { createNativeUI, nativeScroll } from "@rivunex/native/ui";
import { signal } from "@rivunex/core";

declare const rivunexHost: NativeHost<number>, rivunexRoot: number;
const ui = createNativeUI<number>();
const stop = mountNative(rivunexHost, rivunexRoot, () => {
  const count = signal(0);
  return nativeScroll([
    ui.Text({ value: () => String(count()) }),
    ui.Button({ label: "Increment", onPress: () => count.update(n => n + 1) })
  ]);
}, {});
Object.assign(globalThis, {rivunexDispose: stop});
```

Protocol version 1 uses opaque view handles and synchronous operations on the UI thread. Keep callbacks short. The host must detach listeners and dispose the component tree before destroying its JavaScript context. Load only trusted application bundles. The VM is not a sandbox.

## Controls, lifecycle and navigation

- The base kinds are view, text, button and input. Hosts in this preview add scroll and image. Update both hosts before using these controls. `nativeScroll` wraps its children in one content stack. `nativeImage` accepts a bundled resource name and a description.
- `nativeList(items, keyOf, render)` retains rows by stable string key. Pass reactive readers to bindings. Each row has a vertical stack. This is for small lists. Large data sets still need virtualization.
- `@rivunex/native/navigation` registers screens, bounded navigation history and synchronous guards. `NativeScreenView` remounts the current screen. Keep durable state outside the screen. Mount errors propagate, so handle fallible data access before rendering.
- `@rivunex/native/application` installs lifecycle, back, link and disposal callbacks with `Object.assign(globalThis, startNativeApplication(options))`. The pilot forwards Android Back, the iOS edge gesture and VoiceOver escape. Both the app and the TypeScript handler match exact recipe URLs. A URL never establishes identity or authorization.
- The device subpath provides a policy-checked, caller-supplied TypeScript adapter. The pilot exposes haptics and alerts. Camera, location, biometrics, secure storage and local notifications require explicit native application integration. Request access from a user action and handle denial. Never expose raw platform objects to scripts.

## Offline delivery

```ts
import { createOfflineCollection, flushOffline, type NativeStore, type SyncTransport } from "@rivunex/native/offline";
declare const rivunexStore: NativeStore, transport: SyncTransport;
const notes = createOfflineCollection(rivunexStore, "example-installation1-account1");
notes.put("rice", JSON.stringify({ favorite: true }));
const cancel = flushOffline(notes, transport, result => {
  // Schedule another batch on "limit" or at notes.nextAt() on "deferred".
  // Show notes.getConflict() to the user on "conflict".
});
// Call cancel() if the host's time budget expires or the account changes.
```

The host stores one atomic, unencrypted SQLite snapshot per namespace. Use an opaque, distinct namespace for each account and installation. Keep credentials in the platform secret store. Values are limited to 16 KiB of encoded JSON and the snapshot to 256 KiB, including queue and conflict headroom. Heavy synchronous work can block the UI.

Claimed writes lease the head for 30 seconds. A failure schedules exponential backoff from 1 to 60 seconds. A process restart can resend the same mutation ID. The server must authenticate the caller, deduplicate by principal, installation and mutation ID **before** checking the prior revision, and return the authoritative revision. A null value is a deletion. Resolve conflicts with `resolve(mutationId, "local")`, `"remote"`, or a merged `{value}`. A later local edit stays queued.

Supply a transport that completes on the owning JS thread and returns a cancellation function. Trigger a flush on reconnect and foreground. Optional native scheduler adapters let the embedding app request background time. OS scheduling is discretionary. The HeyOven pilot demonstrates local saving with no upload or account connection.
