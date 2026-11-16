"use client";

import { useEffect, useRef } from "react";

export function ConfirmActionDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Batal",
  icon,
  onConfirm,
  onCancel,
  testId,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  icon?: React.ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
  testId?: string;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => cancelRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[95] grid place-items-center bg-slate-950/45 px-4 py-6"
      data-review-ignore
      onKeyDown={(event) => {
        if (event.key === "Escape") onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-action-title"
        aria-describedby="confirm-action-description"
        data-confirm-action-dialog={testId}
        className="w-full max-w-[480px] rounded-2xl border border-[#d8e2ec] bg-white p-5 shadow-[0_24px_70px_rgba(15,45,74,0.24)] sm:p-6"
      >
        <div className="flex items-start gap-3.5">
          {icon ? (
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#e8f1f8] text-[#1b4d78]">
              {icon}
            </span>
          ) : null}
          <div className="min-w-0">
            <h2 id="confirm-action-title" className="text-[17px] font-bold tracking-[-0.01em] text-[#0f2d4a]">
              {title}
            </h2>
            <p id="confirm-action-description" className="mt-2 text-sm font-medium leading-6 text-[#5b6778]">
              {description}
            </p>
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2.5">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            data-confirm-cancel
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-[13px] font-bold text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-4 focus:ring-slate-100"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-rose-600 bg-rose-600 px-4 text-[13px] font-bold text-white shadow-[0_10px_22px_rgba(190,18,60,0.18)] transition hover:bg-rose-700 focus:outline-none focus:ring-4 focus:ring-rose-200"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
