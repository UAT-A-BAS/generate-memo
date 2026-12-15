"use client";

import { useEffect, useRef } from "react";
import { FileJson } from "lucide-react";
import type { AutosavedDraft } from "@/utils/draftAutosave";

function formatSavedAt(value: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function DraftRecoveryDialog({
  candidate,
  onRestore,
  onDiscard,
}: {
  candidate: AutosavedDraft | null;
  onRestore: () => void;
  onDiscard: () => void;
}) {
  const restoreRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!candidate) return;
    const frame = window.requestAnimationFrame(() => restoreRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [candidate]);

  if (!candidate) return null;

  const savedAt = formatSavedAt(candidate.savedAt);

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/45 px-4 py-6" data-review-ignore>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="draft-recovery-title"
        aria-describedby="draft-recovery-description"
        data-draft-recovery-dialog
        className="w-full max-w-[480px] rounded-2xl border border-[#d8e2ec] bg-white p-5 shadow-[0_24px_70px_rgba(15,45,74,0.24)] sm:p-6"
      >
        <div className="flex items-start gap-3.5">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#e8f1f8] text-[#1b4d78]">
            <FileJson size={19} />
          </span>
          <div className="min-w-0">
            <h2 id="draft-recovery-title" className="text-[17px] font-bold tracking-[-0.01em] text-[#0f2d4a]">
              Draft tersimpan ditemukan
            </h2>
            <p id="draft-recovery-description" className="mt-2 text-sm font-medium leading-6 text-[#5b6778]">
              <strong>{candidate.draft.metadata.projectName || "Tanpa nama"}</strong> tersimpan otomatis
              {savedAt ? ` pada ${savedAt}` : ""}. Pulihkan untuk melanjutkan, atau mulai dari memo kosong. Draft lain tersedia di Riwayat.
            </p>
          </div>
        </div>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onDiscard}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-[13px] font-bold text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-4 focus:ring-slate-100"
          >
            Mulai baru
          </button>
          <button
            ref={restoreRef}
            type="button"
            onClick={onRestore}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#1b4d78] bg-[#1b4d78] px-4 text-[13px] font-bold text-white shadow-[0_10px_22px_rgba(27,77,120,0.2)] transition hover:bg-[#163754] focus:outline-none focus:ring-4 focus:ring-[#1b4d78]/15"
          >
            Pulihkan draft
          </button>
        </div>
      </div>
    </div>
  );
}
