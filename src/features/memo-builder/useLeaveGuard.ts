"use client";

import { useEffect } from "react";

type LeaveGuardOptions = {
  enabled: boolean;
  shouldWarn: () => boolean;
  onBeforeWarn?: () => void;
};

/**
 * Browser tab-close guard. The dialog text is owned by the browser, so the only
 * controllable part is whether it appears at all. `shouldWarn` is re-evaluated
 * on every unload attempt, so a field that was filled and then cleared does not
 * keep the warning alive.
 */
export function useLeaveGuard({ enabled, shouldWarn, onBeforeWarn }: LeaveGuardOptions) {
  useEffect(() => {
    if (!enabled) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!shouldWarn()) return;
      onBeforeWarn?.();
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [enabled, onBeforeWarn, shouldWarn]);
}
