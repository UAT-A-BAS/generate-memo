"use client";

import { useEffect } from "react";
import type { MemoDraft } from "@/types/memo";
import { writeAutosavedDraft } from "@/utils/draftAutosave";

const AUTOSAVE_DEBOUNCE_MS = 600;

/**
 * Mirrors the draft into localStorage so the tab-close warning is a safety net
 * and not the only protection. `pagehide` and hidden-tab flushes catch the case
 * where the browser skips `beforeunload` (mobile Safari / WebView) or the user
 * closes the tab before the debounce fires.
 */
export function useDraftAutosave(draft: MemoDraft, { enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (!enabled) return;

    const flush = () => writeAutosavedDraft(draft);
    const handleVisibilityChange = () => {
      if (document.hidden) flush();
    };

    const timer = window.setTimeout(flush, AUTOSAVE_DEBOUNCE_MS);
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [draft, enabled]);
}
