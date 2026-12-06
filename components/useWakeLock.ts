"use client";

import { useEffect } from "react";

type Sentinel = { release: () => Promise<void> };

/**
 * Keep the phone screen on while `active` is true, so it doesn't go dark in the
 * middle of a spoken answer. Browsers drop the lock when the tab is hidden, so
 * it is taken again when the page comes back. Silently does nothing where
 * unsupported (older iPhones). Changing `retryKey` (e.g. right after a tap)
 * asks again, for browsers that only grant it after the person touches the page.
 */
export function useWakeLock(active: boolean, retryKey: unknown = null) {
  useEffect(() => {
    if (!active || typeof navigator === "undefined") return;
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Sentinel> } }).wakeLock;
    if (!wl) return;
    let lock: Sentinel | null = null;
    let cancelled = false;
    const take = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const l = await wl.request("screen");
        if (cancelled) l.release().catch(() => {});
        else lock = l;
      } catch {
        // denied (e.g. low battery mode); nothing to do
      }
    };
    const onVis = () => {
      if (document.visibilityState === "visible") take();
    };
    take();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVis);
      lock?.release().catch(() => {});
    };
  }, [active, retryKey]);
}
