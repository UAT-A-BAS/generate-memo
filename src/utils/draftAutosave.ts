import type { MemoDraft } from "@/types/memo";
import { normalizeMemoDraft } from "@/templates/bcaMemoTemplate";
import { hasMeaningfulDraftContent } from "./draftContent";
import { createId } from "./ids";

export const DRAFT_AUTOSAVE_KEY = "memo-builder-fresh:autosave-v1";
const prefix = DRAFT_AUTOSAVE_KEY + ":";
const versions = "memo-builder-fresh:version:";
const lastKey = "memo-builder-fresh:last-slot";
// A duplicated tab inherits sessionStorage. Each document must write to its own slot.
function documentSlot() {
  if (typeof window !== "undefined") {
    try {
      const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
      const previous = sessionStorage.getItem(lastKey);
      sessionStorage.removeItem(lastKey);
      if (navigation?.type === "reload" && previous?.startsWith(prefix)) return previous;
    } catch { /* Blocked storage. */ }
  }
  return prefix + createId("tab");
}
const slot = documentSlot();
export type AutosavedDraft = { savedAt: string; draft: MemoDraft; key: string };

export function savedDrafts(includeVersions = true): AutosavedDraft[] {
  const results: AutosavedDraft[] = [];
  try {
    for (const key of Object.keys(localStorage)) {
      if (key !== DRAFT_AUTOSAVE_KEY && !key.startsWith(prefix) &&
          !(includeVersions && key.startsWith(versions))) continue;
      try {
        const item = JSON.parse(localStorage.getItem(key) || "null");
        if (item?.draft?.metadata && typeof item.savedAt === "string") {
          results.push({ key, savedAt: item.savedAt, draft: normalizeMemoDraft(item.draft) });
        }
      } catch { /* Skip unreadable entries without removing other drafts. */ }
    }
  } catch { /* Storage may be disabled. */ }
  return results.sort((a,b) => b.savedAt.localeCompare(a.savedAt));
}

export function readAutosavedDraft() {
  const drafts = savedDrafts(false);
  return drafts.find(item => item.key === slot) ?? drafts[0] ?? null;
}

export function clearAutosavedDraft(key = slot, savedAt?: string) {
  try {
    if (savedAt && JSON.parse(localStorage.getItem(key) || "null")?.savedAt !== savedAt) return;
    localStorage.removeItem(key);
  } catch { /* Storage unavailable. */ }
}

export function writeAutosavedDraft(draft: MemoDraft, snapshot = false) {
  try {
    if (!hasMeaningfulDraftContent(draft)) {
      if (!snapshot) clearAutosavedDraft();
      return true;
    }
    const key = snapshot ? versions + createId("snapshot") : slot;
    localStorage.setItem(key, JSON.stringify({ savedAt: new Date().toISOString(), draft }));
    if (snapshot) {
      savedDrafts().filter(item => item.key.startsWith(versions)).slice(5)
        .forEach(item => clearAutosavedDraft(item.key));
    } else {
      sessionStorage.setItem(lastKey, slot);
    }
    return true;
  } catch { return false; }
}
