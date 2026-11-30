import { useEffect } from "react";

type WakeLockSentinelLike = { release: () => Promise<void> } | null;

/** Keep the screen awake while `active`. Re-acquires on tab refocus. No-op if
 *  the Wake Lock API is missing (older/cheap phones) — harmless. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    let sentinel: WakeLockSentinelLike = null;
    let cancelled = false;

    const request = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (t: "screen") => Promise<WakeLockSentinelLike> };
        };
        if (nav.wakeLock && document.visibilityState === "visible") {
          sentinel = await nav.wakeLock.request("screen");
        }
      } catch {
        /* denied / unsupported — ignore */
      }
    };

    const onVisible = () => {
      if (!cancelled && document.visibilityState === "visible") void request();
    };

    void request();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      void sentinel?.release?.().catch(() => undefined);
    };
  }, [active]);
}
