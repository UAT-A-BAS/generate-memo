import type { MemoDraft } from "@/types/memo";
import { normalizeMemoDraft } from "@/templates/bcaMemoTemplate";
import { hasMeaningfulDraftContent } from "./draftContent";

export const DRAFT_AUTOSAVE_KEY = "memo-builder-fresh:autosave-v1";

export type AutosavedDraft = {
  savedAt: string;
  draft: MemoDraft;
};

export function readAutosavedDraft(): AutosavedDraft | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(DRAFT_AUTOSAVE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as { savedAt?: unknown; draft?: unknown } | null;
    if (!parsed || typeof parsed !== "object" || !parsed.draft || typeof parsed.draft !== "object") {
      clearAutosavedDraft();
      return null;
    }

    const draft = normalizeMemoDraft(parsed.draft as Partial<MemoDraft>);
    if (!hasMeaningfulDraftContent(draft)) return null;

    return {
      savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : "",
      draft,
    };
  } catch {
    clearAutosavedDraft();
    return null;
  }
}

export function writeAutosavedDraft(draft: MemoDraft) {
  if (typeof window === "undefined") return;

  try {
    if (!hasMeaningfulDraftContent(draft)) {
      window.localStorage.removeItem(DRAFT_AUTOSAVE_KEY);
      return;
    }

    const payload: AutosavedDraft = {
      savedAt: new Date().toISOString(),
      draft,
    };
    window.localStorage.setItem(DRAFT_AUTOSAVE_KEY, JSON.stringify(payload));
  } catch {
    // Private mode, blocked storage, or quota errors must never block editing.
  }
}

export function clearAutosavedDraft() {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.removeItem(DRAFT_AUTOSAVE_KEY);
  } catch {
    // Ignore blocked storage; the draft still lives in memory.
  }
}
