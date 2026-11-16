import type { MemoDraft } from "@/types/memo";
import { createInitialMemoDraft } from "@/templates/bcaMemoTemplate";

/**
 * Keys that change on their own and therefore must never decide whether a
 * draft "has content". Row ids are generated per instance, timestamps move on
 * every edit, and the audit log only mirrors actions that are already visible
 * elsewhere in the draft.
 */
const VOLATILE_DRAFT_KEYS = new Set(["id", "updatedAt", "reviewAuditLog"]);

/**
 * Generated identifiers are not all named `id`: rows also carry `dateGroupId`,
 * `sectionGroupId`, `targetId`, and heading ids. Every one of them is created
 * fresh per draft instance, so they must not make an untouched draft look dirty.
 */
function isVolatileKey(key: string) {
  return (
    VOLATILE_DRAFT_KEYS.has(key) ||
    key.endsWith("Id") ||
    key.endsWith("Ids")
  );
}

function normalizeForComparison(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeForComparison);
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const normalized: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      if (isVolatileKey(key)) continue;
      normalized[key] = normalizeForComparison(record[key]);
    }
    return normalized;
  }
  return value;
}

let blankDraftSignature: string | null = null;

function signatureOf(draft: MemoDraft) {
  return JSON.stringify(normalizeForComparison(draft));
}

function blankSignature() {
  blankDraftSignature ??= signatureOf(createInitialMemoDraft());
  return blankDraftSignature;
}

/**
 * True as soon as the draft differs from a freshly created blank memo, even by
 * a placeholder-free toggle. Filling a field and clearing it again goes back to
 * false, because the result is compared against the blank baseline and not
 * against an edit counter.
 */
export function hasMeaningfulDraftContent(draft: MemoDraft) {
  return signatureOf(draft) !== blankSignature();
}
