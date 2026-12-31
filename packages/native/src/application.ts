import { signal } from "@rivunex/core";
import type { NativeNavigation } from "./navigation.js";

export type ActivityState = "active" | "background";
export interface NativeCallbacks {
  rivunexBack(): boolean;
  rivunexLifecycle(state: ActivityState): void;
  rivunexOpenURL(url: string): boolean;
  rivunexDispose(): void;
}

export interface NativeFeedback {
  alert(title: string, message: string): void;
  haptic(): void;
}

interface ApplicationOptions {
  navigation: NativeNavigation;
  mount: (state: () => ActivityState) => () => void;
  onForeground?: () => void;
  openURL?: (url: string) => boolean;
}

/** One instance per trusted JS context. The host owns the OS events. */
export function startNativeApplication(options: ApplicationOptions): NativeCallbacks {
  const state = signal<ActivityState>("active");
  let closed = false;
  const stop = options.mount(() => state());
  return Object.freeze({
    rivunexBack() {
      if (closed || state() !== "active" || !options.navigation.canGoBack()) return false;
      // A guard may block a pop. The OS must still consider the event consumed.
      options.navigation.back();
      return true;
    },
    rivunexLifecycle(next: ActivityState) {
      if (closed || state() === next) return;
      if (next !== "active" && next !== "background") throw Error("Unknown activity state");
      state.set(next);
      if (next === "active") options.onForeground?.();
    },
    rivunexOpenURL(url: string) {
      if (closed || typeof url !== "string" || url.length > 2048 || /[\u0000-\u0020\u007f]/.test(url)) return false;
      // Cold starts may receive the link before the first foreground notification.
      return options.openURL?.(url) === true;
    },
    rivunexDispose() {
      if (closed) return;
      closed = true;
      try { stop(); } finally { options.navigation.dispose(); }
    }
  });
}
