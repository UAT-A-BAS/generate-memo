"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import type { DragEndEvent } from "@dnd-kit/core";
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  FileDown,
  FileJson,
  FileText,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCcw,
  Share2,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  ActivityRow,
  Bureau,
  CustomSection,
  CustomSectionAnchor,
  DevelopmentRow,
  MemoDraft,
  MemoMetadata,
  MemoType,
  ReviewAuditAction,
  ReviewAuditLogEntry,
  ReviewComment,
  ScenarioHeading,
  ScenarioRow,
} from "@/types/memo";
import { DateRangePicker, type DateRangeValue } from "@/components/DateRangePicker";
import { DragDropList } from "@/components/DragDropList";
import { RecipientList } from "@/components/RecipientList";
import { SectionTitle } from "@/components/SectionTitle";
import { RichTextEditor } from "@/editor/RichTextEditor";
import { richTextToPlainText } from "@/utils/richText";
import {
  createActivityRow,
  createContactRow,
  createDevelopmentRow,
  createScenarioRow,
  createSignerRow,
  createInitialMemoDraft,
  normalizeMemoDraft,
} from "@/templates/bcaMemoTemplate";

import { paginateMemoDraft } from "@/pagination/paginate";
import { useMemoDraftStore } from "@/store/useMemoDraftStore";
import { generateMomJsonToMemoDraft } from "@/utils/generateMomJsonToMemoDraft";
import { importMomScenarioRows } from "@/utils/importMomScenarios";
import { parseJsonStrippingExcelCarriageReturns } from "@/utils/excelEscapes";
import { importScenarioWorkbook, type ScenarioWorkbookPreview, type ScenarioWorkbookSheet } from "@/utils/importScenarioWorkbook";
import {
  buildScenarioHierarchy,
  computeScenarioLabels,
  flattenScenarioHierarchy,
  normalizeScenarioHeadingCode,
  scenarioHeadingName,
  scenarioHeadingPath,
  setScenarioHeadingCode,
  type ScenarioHierarchyNode,
  withScenarioHeadingPath,
} from "@/utils/scenarioHierarchy";
import { ScenarioImportDialog } from "./ScenarioImportDialog";
import { ConfirmActionDialog } from "./ConfirmActionDialog";
import { DraftRecoveryDialog } from "./DraftRecoveryDialog";
import { useDraftAutosave } from "./useDraftAutosave";
import { useLeaveGuard } from "./useLeaveGuard";
import { MemoPreview } from "@/preview/MemoPreview";
import { useMemoCollaboration } from "@/collaboration/useMemoCollaboration";
import { COLLABORATION_DISABLED } from "@/collaboration/workerUrl";
import {
  getStoredCollaboratorIdentity,
  saveCollaboratorIdentity,
} from "@/collaboration/collaboratorIdentity";
import {
  isPowerAppsRoomId,
  powerAppsLaunchContextFromUrl,
  powerAppsPortalRoomLink,
  type PowerAppsLaunchContext,
} from "@/collaboration/powerAppsPortal";
import { createId } from "@/utils/ids";
import { hasMeaningfulDraftContent } from "@/utils/draftContent";
import {
  clearAutosavedDraft,
  savedDrafts,
  readAutosavedDraft,
  writeAutosavedDraft,
  type AutosavedDraft,
} from "@/utils/draftAutosave";
import {
  CUSTOM_SECTION_ANCHORS,
  createCustomSection,
  customSectionAnchorLabel,
  reorderCustomSection,
} from "@/utils/customSections";
import {
  activityDateSelectionError,
  formatActivityDateRangeID,
} from "@/utils/formatDateRangeID";
import { focusEditorField, revealEditorTarget } from "@/utils/fieldNavigation";

const memoTypes: MemoType[] = [
  "Pilot",
  "Nasional",
];

const FIELD_NAVIGATION_EVENT = "memo-builder:navigate-field";

const bureaus: Bureau[] = [
  "A",
  "B",
  "C",
  "D",
];

function scheduleTitle(type: MemoType) {
  return type === "Pilot" ? "Jadwal Verifikasi Pilot Implementasi" : "Jadwal Verifikasi Implementasi";
}

function alphaIndex(index: number) {
  let value = index + 1;
  let result = "";

  while (value > 0) {
    const remainder = (value - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    value = Math.floor((value - 1) / 26);
  }

  return result;
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

function safeFilePart(value: string) {
  return value
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/[. ]+$/g, "") || "Memo";
}

function fitTextarea(element: HTMLTextAreaElement | null) {
  if (!element) return;
  element.style.height = "auto";
  element.style.height = `${Math.max(42, element.scrollHeight)}px`;
}

function AutoResizeTextarea({
  onInput,
  style,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    fitTextarea(ref.current);
  }, [props.value]);

  return (
    <textarea
      {...props}
      ref={ref}
      style={{ ...style, overflowY: "hidden", resize: "none" }}
      onInput={(event) => {
        fitTextarea(event.currentTarget);
        onInput?.(event);
      }}
    />
  );
}

function FieldLabel({
  label,
  children,
  required = false,
  fieldId,
  asGroup = false,
}: {
  label: string;
  children: React.ReactNode;
  required?: boolean;
  fieldId?: string;
  asGroup?: boolean;
}) {
  const Root = asGroup ? "div" : "label";

  return (
    <Root
      className="grid content-start gap-1 text-[13px] font-semibold text-slate-700"
      data-field-id={fieldId}
      data-field-label={label}
    >
      <span>
        {label}
        {required ? <span className="text-red-600"> *</span> : null}
      </span>
      {children}
    </Root>
  );
}

type DraftUpdater = (
  updater: (draft: MemoDraft) => MemoDraft,
  recordHistory?: boolean,
) => void;

type ValidationIssue = {
  id: string;
  label: string;
};

function hasText(value?: string) {
  return Boolean(value?.trim());
}

function hasRichText(value: Parameters<typeof richTextToPlainText>[0]) {
  return hasText(richTextToPlainText(value));
}

function validateMemoDraft(draft: MemoDraft): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (id: string, label: string) => issues.push({ id, label });

  if (!hasText(draft.metadata.memoType)) add("memoType", "Jenis Implementasi");
  if (!hasText(draft.metadata.bureau)) add("bureau", "Bureau UAT");
  if (!hasText(draft.metadata.projectName)) add("projectName", "Nama Project");
  if (!hasText(draft.metadata.perihal)) add("perihal", "Perihal");

  draft.recipients.forEach((recipient, index) => {
    if (!hasText(recipient.position)) add(`recipient-${recipient.id}`, `Kepada ${index + 1}: Jabatan / Unit`);
  });

  draft.ccRecipients.forEach((recipient, index) => {
    if (!hasText(recipient.position)) add(`recipient-${recipient.id}`, `Tembusan ${index + 1}: Jabatan / Unit`);
  });

  if (draft.referenceEnabled && !hasRichText(draft.reference)) {
    add("reference", "Daftar Referensi");
  }

  draft.developmentRows.forEach((row, index) => {
    if (!hasRichText(row.item)) add(`development-item-${row.id}`, `Lingkup Pengembangan ${index + 1}: Item`);
    if (!hasRichText(row.description)) add(`development-description-${row.id}`, `Lingkup Pengembangan ${index + 1}: Keterangan`);
  });

  if (!hasText(draft.pilotSchedule.startDate) || !hasText(draft.pilotSchedule.endDate)) {
    add("schedule", `${scheduleTitle(draft.metadata.memoType)}: Tanggal`);
  }

  draft.activities.forEach((row, index) => {
    const dateError = activityDateSelectionError(row.startDate, row.endDate, row.dates);
    if (dateError === "empty") {
      add(`activity-date-${row.id}`, `Aktivitas ${index + 1}: Tanggal wajib diisi`);
    } else if (dateError === "invalid") {
      add(`activity-date-${row.id}`, `Aktivitas ${index + 1}: Tanggal tidak valid`);
    }
    if (!hasText(row.owner)) add(`activity-owner-${row.id}`, `Aktivitas ${index + 1}: PIC`);
    if (!hasRichText(row.activity)) add(`activity-text-${row.id}`, `Aktivitas ${index + 1}: Aktivitas`);
  });

  if (draft.metadata.accessLinkEnabled && !hasText(draft.metadata.accessLink)) {
    add("accessLink", "URL Akses");
  }

  draft.contacts.forEach((contact, index) => {
    if (!hasText(contact.name)) add(`contact-name-${contact.id}`, `PIC yang Dapat Dihubungi ${index + 1}: Nama`);
    if (!hasText(contact.email)) add(`contact-email-${contact.id}`, `PIC yang Dapat Dihubungi ${index + 1}: Email`);
  });

  draft.customSections.forEach((section, index) => {
    if (!section.enabled) return;
    if (!hasText(section.title)) add(`custom-title-${section.id}`, `Section Tambahan ${index + 1}: Judul`);
    if (!hasRichText(section.content)) add(`custom-content-${section.id}`, `Section Tambahan ${index + 1}: Isi`);
  });

  draft.signers.forEach((signer, index) => {
    if (!hasText(signer.name)) add(`signer-name-${signer.id}`, `Signature ${index + 1}: Nama`);
    if (!hasText(signer.title)) add(`signer-title-${signer.id}`, `Signature ${index + 1}: Jabatan`);
  });

  if (!hasText(draft.initials)) add("initials", "Inisial");
  if (!hasText(draft.initialsBureau)) add("initialsBureau", "UAT");

  const validatedDateGroups = new Set<string>();
  const validatedHeadingGroups = new Set<string>();
  const sectionIdsByDate = new Map<string, Set<string>>();
  draft.appendixScenarios.forEach((row) => {
    const firstHeading = scenarioHeadingPath(row)[0];
    if (!firstHeading) return;
    const dateGroupKey = row.dateGroupId ?? row.id;
    const sectionIds = sectionIdsByDate.get(dateGroupKey) ?? new Set<string>();
    sectionIds.add(firstHeading.id);
    sectionIdsByDate.set(dateGroupKey, sectionIds);
  });
  draft.appendixScenarios.forEach((row, index) => {
    const dateGroupKey = row.dateGroupId ?? row.id;
    if (!validatedDateGroups.has(dateGroupKey)) {
      validatedDateGroups.add(dateGroupKey);
      const dateError = activityDateSelectionError(row.startDate, row.endDate, row.dates);
      if (dateError === "empty") {
        add(`scenario-date-${row.id}`, `Lampiran Skenario ${index + 1}: Tanggal wajib diisi`);
      } else if (dateError === "invalid") {
        add(`scenario-date-${row.id}`, `Lampiran Skenario ${index + 1}: Tanggal tidak valid`);
      }
    }
    scenarioHeadingPath(row).forEach((heading, headingIndex) => {
      if (validatedHeadingGroups.has(heading.id)) return;
      validatedHeadingGroups.add(heading.id);
      const titleIsRequired = headingIndex > 0 || (sectionIdsByDate.get(dateGroupKey)?.size ?? 0) > 1;
      if (titleIsRequired && !hasText(heading.title)) {
        add(
          headingIndex === 0 ? `scenario-section-${row.id}` : `scenario-heading-${heading.id}`,
          `Lampiran Skenario ${index + 1}: ${scenarioHeadingName(headingIndex + 1)}`,
        );
      }
    });
    if (!hasText(row.pic)) add(`scenario-pic-${row.id}`, `Lampiran Skenario ${index + 1}: PIC`);
    if (!hasRichText(row.scenario)) add(`scenario-text-${row.id}`, `Lampiran Skenario ${index + 1}: Skenario`);
    if (!hasRichText(row.expectedResult)) add(`scenario-expected-${row.id}`, `Lampiran Skenario ${index + 1}: Expected Result`);
  });

  return issues;
}

function jumpToValidationIssue(issues: ValidationIssue[]) {
  const firstIssue = issues[0];
  if (!firstIssue) return;

  if (focusEditorField(firstIssue.id) && !firstIssue.id.startsWith("scenario-")) return;

  window.dispatchEvent(new CustomEvent(FIELD_NAVIGATION_EVENT, { detail: { fieldId: firstIssue.id } }));
  window.setTimeout(() => {
    if (!focusEditorField(firstIssue.id)) {
      document.querySelector("[data-validation-panel]")?.scrollIntoView({
        block: "center",
        behavior: "smooth",
      });
    }
  }, 120);
}

function Panel({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`min-w-0 rounded-[22px] border border-[#c9d3df] bg-white/95 p-4 shadow-[0_18px_40px_rgba(31,45,61,0.08)] xl:p-5 ${className}`}>
      {children}
    </section>
  );
}

function IconButton({
  children,
  onClick,
  variant = "secondary",
  disabled,
  className = "",
  ...buttonProps
}: {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "danger" | "word";
  disabled?: boolean;
  className?: string;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children" | "onClick" | "disabled">) {
  const variants = {
    primary: "border-[#1b4d78] bg-[#1b4d78] text-white shadow-[0_10px_24px_rgba(27,77,120,0.18)] hover:bg-[#163754]",
    secondary: "border-[#c9d3df] bg-[#eef4fa] text-[#1b4d78] hover:bg-[#e3edf7]",
    danger: "border-rose-200 bg-white text-rose-600 hover:bg-rose-50",
    word: "border-[#1b4d78] bg-[#1b4d78] text-white hover:bg-[#163754]",
  };

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      {...buttonProps}
      className={`inline-flex h-9 items-center justify-center gap-2 rounded-[14px] border px-3 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-[#1b4d78]/15 disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

function AppleToolbarButton({
  children,
  onClick,
  disabled,
  tone = "default",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  tone?: "default" | "primary" | "danger";
}) {
  const tones = {
    default:
      "border-white/25 bg-white/10 text-white shadow-none hover:bg-white/16",
    primary:
      "border-white/70 bg-white/92 text-[#1b4d78] shadow-none hover:bg-white",
    danger:
      "border-white/25 bg-white/10 text-white shadow-none hover:bg-white/16",
  };

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-[12px] border px-4 text-[13px] font-semibold leading-none backdrop-blur transition duration-200 ease-out hover:-translate-y-px focus:outline-none focus:ring-2 focus:ring-white/25 active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-45 ${tones[tone]}`}
    >
      {children}
    </button>
  );
}

function SyncPill({
  label,
  tone = "neutral",
  title,
  unsaved = false,
}: {
  label: string;
  tone?: "neutral" | "live" | "saved" | "syncing" | "offline";
  title?: string;
  unsaved?: boolean;
}) {
  const toneClass = {
    neutral: "border-white/18 bg-white/10 text-white/88",
    live: "border-emerald-200/80 bg-emerald-50/80 text-emerald-800",
    saved: "border-emerald-200/80 bg-emerald-50/80 text-emerald-800",
    syncing: "border-amber-200/80 bg-amber-50/85 text-amber-800",
    offline: "border-rose-200/80 bg-rose-50/85 text-rose-700",
  }[tone];
  const dotClass = {
    neutral: "bg-slate-400/80",
    live: "bg-emerald-600",
    saved: "bg-emerald-600",
    syncing: "bg-amber-400",
    offline: "bg-rose-600",
  }[tone];

  return (
    <span
      className={`inline-flex min-h-10 items-center gap-2 rounded-[12px] border px-3.5 text-[12px] font-semibold leading-none shadow-none backdrop-blur ${toneClass}`}
      role="status"
      aria-live="polite"
      title={title}
      data-unsaved-pill={unsaved ? "" : undefined}
    >
      <span className={`h-2.5 w-2.5 rounded-full shadow-[0_0_0_3px_rgba(255,255,255,0.7)] ${dotClass}`} aria-hidden="true" />
      {label}
    </span>
  );
}

function CollaborationPanel({
  collaboration,
  onStart,
}: {
  collaboration: ReturnType<typeof useMemoCollaboration>;
  onStart: () => void;
}) {
  const [copied, setCopied] = useState(false);

  async function copyLink() {
    await collaboration.copyLink();
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  const syncTone =
    collaboration.status === "saved"
      ? "saved"
      : collaboration.status === "connected"
        ? "live"
        : collaboration.status === "offline"
          ? "offline"
          : "syncing";

  return (
    <div
      className="flex flex-wrap items-center gap-2 rounded-[16px] border border-white/18 bg-white/10 p-1.5 shadow-none backdrop-blur"
      aria-label="Kolaborasi realtime"
      data-review-ignore
    >
      <AppleToolbarButton
        onClick={() => {
          onStart();
          setCopied(false);
        }}
        tone="primary"
      >
        <Share2 size={16} />
        {collaboration.active ? "Restart Collab" : "Start Collab"}
      </AppleToolbarButton>
      {collaboration.active ? (
        <AppleToolbarButton onClick={copyLink}>
          <Copy size={16} />
          {copied ? "Copied" : "Copy Link"}
        </AppleToolbarButton>
      ) : null}
      <SyncPill label={collaboration.modeLabel} tone={collaboration.active ? "live" : "neutral"} />
      <SyncPill label={collaboration.syncLabel} tone={syncTone} />
      {collaboration.identityLabel ? (
        <SyncPill label={collaboration.identityLabel} tone="neutral" />
      ) : null}
      <SyncPill label={`Users: ${Math.max(1, collaboration.collaborators.length)}`} tone="neutral" />
      <SyncPill label={`Last synced: ${collaboration.lastSyncedAt ?? "-"}`} tone="neutral" />
      {collaboration.lastError ? (
        <span
          className="max-w-72 rounded-[12px] border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] font-semibold text-rose-700"
          role="alert"
          data-collaboration-error
        >
          {collaboration.lastError}
        </span>
      ) : null}
    </div>
  );
}

type ReviewTarget = Pick<ReviewComment, "type" | "targetId" | "targetLabel" | "path">;

type CommentDialogState = {
  mode: "add" | "edit" | "reply";
  target: ReviewTarget;
  commentId?: string;
};

type IdentityDialogAction = "add-comment" | "start-collab" | "join-collab";

type IdentityDialogState = {
  action: IdentityDialogAction;
};

function cleanTargetLabel(value: string) {
  return value
    .replace(/\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function elementPathFrom(root: HTMLElement, element: HTMLElement) {
  const path: number[] = [];
  let current: HTMLElement | null = element;

  while (current && current !== root) {
    const parentElement: HTMLElement | null = current.parentElement;
    if (!parentElement) return [];
    path.unshift(Array.from(parentElement.children).indexOf(current));
    current = parentElement;
  }

  return current === root ? path : [];
}

function elementFromPath(root: HTMLElement, path: number[]) {
  return path.reduce<Element | null>((node, index) => node?.children.item(index) ?? null, root);
}

function targetLabelFromElement(element: HTMLElement) {
  const explicitLabel = element.closest<HTMLElement>("[data-field-label]")?.dataset.fieldLabel;
  if (explicitLabel) return cleanTargetLabel(explicitLabel);

  const fieldLabel = element.closest("label");
  const labelText = fieldLabel?.querySelector("span")?.textContent ?? fieldLabel?.textContent;
  if (labelText) return cleanTargetLabel(labelText);

  const sectionTitle = element.closest("section")?.querySelector("h2, h3")?.textContent;
  if (sectionTitle) return cleanTargetLabel(sectionTitle);

  return element.dataset.fieldId ?? "Area terkait";
}

function reviewTargetFromElement(element: HTMLElement, root: HTMLElement): ReviewTarget | null {
  const target = element.closest<HTMLElement>("[data-field-id]");
  if (target) {
    return {
      type: "field",
      targetId: target.dataset.fieldId ?? "",
      targetLabel: targetLabelFromElement(target),
      path: elementPathFrom(root, target),
    };
  }

  const previewTarget = element.closest<HTMLElement>("[data-preview-field-id]");
  const previewFieldId = previewTarget?.dataset.previewFieldId;
  if (!previewFieldId) return null;

  const editorTarget = root.querySelector<HTMLElement>(
    `[data-field-id="${CSS.escape(previewFieldId)}"]`,
  );
  if (!editorTarget) return null;

  return {
    type: "field",
    targetId: previewFieldId,
    targetLabel: targetLabelFromElement(editorTarget),
    path: elementPathFrom(root, editorTarget),
  };
}

function findReviewTargetElement(comment: ReviewComment, root: HTMLElement) {
  if (comment.targetId) {
    const byFieldId = root.querySelector<HTMLElement>(`[data-field-id="${CSS.escape(comment.targetId)}"]`);
    if (byFieldId) return byFieldId;
  }

  if (comment.path.length) {
    const byPath = elementFromPath(root, comment.path);
    if (byPath instanceof HTMLElement) return byPath;
  }

  return null;
}

function focusReviewTarget(comment: ReviewComment, root: HTMLElement | null) {
  if (!root) return;
  document
    .querySelectorAll(".review-target-highlight")
    .forEach((element) => element.classList.remove("review-target-highlight"));

  const target = findReviewTargetElement(comment, root);
  if (!target) return;

  revealEditorTarget(target);
  target.classList.add("review-target-highlight");
  target.scrollIntoView({ block: "center", behavior: "smooth", inline: "nearest" });
  const focusTarget = target.matches("input, textarea, select, .ProseMirror")
    ? target
    : target.querySelector<HTMLElement>(".ProseMirror") ??
      target.querySelector<HTMLElement>("input, textarea, select");
  window.setTimeout(() => focusTarget?.focus({ preventScroll: true }), 250);
  window.setTimeout(() => target.classList.remove("review-target-highlight"), 4500);
}

function formatCommentTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ReviewCommentsPopup({
  open,
  comments,
  auditLog,
  commentMode,
  onToggleOpen,
  onToggleCommentMode,
  onFocus,
  onReply,
  onEdit,
  onToggleResolve,
  onDelete,
}: {
  open: boolean;
  comments: ReviewComment[];
  auditLog: ReviewAuditLogEntry[];
  commentMode: boolean;
  onToggleOpen: () => void;
  onToggleCommentMode: () => void;
  onFocus: (comment: ReviewComment) => void;
  onReply: (comment: ReviewComment) => void;
  onEdit: (comment: ReviewComment) => void;
  onToggleResolve: (comment: ReviewComment) => void;
  onDelete: (comment: ReviewComment) => void;
}) {
  const sortedComments = [...comments].sort((a, b) => {
    if (a.resolved !== b.resolved) return a.resolved ? 1 : -1;
    return new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime();
  });
  const [filter, setFilter] = useState<"all" | "unresolved" | "resolved">("all");
  const [expandedLogs, setExpandedLogs] = useState<Set<string>>(new Set());
  const unresolvedCount = comments.filter((comment) => !comment.resolved).length;
  const resolvedCount = comments.length - unresolvedCount;
  const visibleComments = sortedComments.filter((comment) => {
    if (filter === "unresolved") return !comment.resolved;
    if (filter === "resolved") return comment.resolved;
    return true;
  });
  const commentAuditEntries = (comment: ReviewComment) =>
    auditLog.filter((entry) => entry.commentId === comment.id);
  const statusAuditEntry = (comment: ReviewComment) =>
    [...commentAuditEntries(comment)]
      .reverse()
      .find((entry) =>
        comment.resolved
          ? entry.action === "comment-resolved"
          : entry.action === "comment-replied" || entry.action === "comment-reopened",
      );
  const toggleLog = (commentId: string) => {
    setExpandedLogs((current) => {
      const next = new Set(current);
      if (next.has(commentId)) next.delete(commentId);
      else next.add(commentId);
      return next;
    });
  };

  return (
    <div data-review-ignore>
      {open ? (
        <section
          id="review-comments-popup"
          className="review-comments-font fixed bottom-[78px] right-[18px] z-50 isolate grid max-h-[min(680px,calc(100dvh-110px))] w-[min(720px,calc(100vw-36px))] grid-rows-[auto_auto_minmax(0,1fr)] gap-3 overflow-hidden rounded-xl border border-[#b9c9dc] bg-white p-3.5 shadow-[0_18px_42px_rgba(31,45,61,0.18)] [backdrop-filter:none] [contain:layout_paint]"
          aria-labelledby="review-comments-title"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 id="review-comments-title" className="text-sm font-bold text-[#1c2734]">
                Komentar Review
              </h2>
              <p className="mt-0.5 text-xs font-extrabold text-[#5b6778]">
                {unresolvedCount} unresolved, {resolvedCount} resolved
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleOpen}
              className="grid h-11 w-11 place-items-center rounded-lg border border-[#c9d3df] bg-white text-[#5b6778] shadow-sm transition hover:bg-[#f7f9fc] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20"
              aria-label="Tutup komentar review"
              title="Tutup komentar"
            >
              <X size={16} />
            </button>
          </div>

          <div className="grid grid-cols-[1fr_minmax(118px,auto)] items-center gap-2">
            <button
              type="button"
              onClick={onToggleCommentMode}
              aria-pressed={commentMode}
              className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 text-xs font-extrabold transition focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20 ${
                commentMode
                  ? "border-[#2563eb] bg-[#1b4d78] text-white shadow-[0_10px_22px_rgba(27,77,120,0.18)]"
                  : "border-[#c9d3df] bg-white text-[#163754] hover:bg-[#eef6ff]"
              }`}
            >
              {commentMode ? <Check size={15} /> : <MessageSquare size={15} />}
              Add Comment
            </button>
            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value as "all" | "unresolved" | "resolved")}
              aria-label="Filter komentar"
              className="min-h-11 rounded-lg border border-[#c9d3df] bg-white px-3 text-xs font-extrabold text-[#1c2734] outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/20"
            >
              <option value="all">All</option>
              <option value="unresolved">Unresolved</option>
              <option value="resolved">Resolved</option>
            </select>
          </div>

          <div className="min-h-0 overflow-auto">
            {visibleComments.length ? (
              <div className="grid gap-2">
                {visibleComments.map((comment) => {
                  const entries = commentAuditEntries(comment);
                  const statusEntry = statusAuditEntry(comment);
                  const logExpanded = expandedLogs.has(comment.id);

                  return (
                    <article
                      key={comment.id}
                      data-review-comment-status={comment.resolved ? "resolved" : "unresolved"}
                      className={`grid min-w-0 gap-2 rounded-xl border border-[#b9c9dc] border-l-[5px] p-3.5 ${
                        comment.resolved
                          ? "border-l-[#4ba37a] bg-[#f8fbfa] text-[#1c2734]"
                          : "border-l-[#0b84d8] bg-gradient-to-b from-white to-[#f8fbff] text-[#1c2734]"
                      }`}
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs font-extrabold text-[#163754]">
                        <span className={`inline-flex min-h-[24px] items-center rounded-full px-2.5 text-[11px] font-black ${
                          comment.resolved
                            ? "bg-[#e7f6ee] text-[#2f8b64]"
                            : "bg-[#fff200] text-[#5c4300]"
                        }`}>
                          {comment.resolved ? "Resolved" : "Unresolved"}
                        </span>
                        <span>{comment.author || "Reviewer"}</span>
                        <span>{comment.replies.length} reply</span>
                        <span>{formatCommentTime(comment.updatedAt || comment.createdAt)}</span>
                      </div>

                      {statusEntry ? (
                        <p className="text-[11px] font-bold text-[#7a8596]">
                          {comment.resolved ? "Solved" : "Reply dibuat"} oleh {statusEntry.actor || "Reviewer"},{" "}
                          {formatCommentTime(statusEntry.createdAt)}
                        </p>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => onFocus(comment)}
                        className="w-fit rounded-full bg-[#d9e8f5] px-2.5 py-1.5 text-left text-xs font-black text-[#163754] transition hover:bg-[#c8deef] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20"
                      >
                        Lihat field: {comment.targetLabel}
                      </button>
                      <p
                        data-review-comment-body
                        className="m-0 min-h-11 whitespace-pre-wrap break-words text-[13px] leading-[1.4] text-[#1c2734] [overflow-wrap:anywhere]"
                      >
                        {comment.text}
                      </p>

                      {comment.replies.length ? (
                        <div className="grid gap-2 border-l-2 border-[#c8deef] pl-3">
                          {comment.replies.map((reply) => (
                            <div key={reply.id} className="rounded-lg bg-[#eef6ff] px-3 py-2">
                              <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold text-[#5b6778]">
                                <span>Reply</span>
                                <span className="text-[#163754]">{reply.author || "Reviewer"}</span>
                                <span>{formatCommentTime(reply.createdAt)}</span>
                              </div>
                              <p
                                data-review-reply-body
                                className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-[1.4] text-[#1c2734] [overflow-wrap:anywhere]"
                              >
                                {reply.text}
                              </p>
                            </div>
                          ))}
                        </div>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => toggleLog(comment.id)}
                        className="flex min-h-8 w-fit items-center gap-1 text-xs font-extrabold text-[#40566e] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb]/20"
                        aria-expanded={logExpanded}
                        aria-label={`Log Comment (${entries.length})`}
                      >
                        {logExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        Log Comment ({entries.length})
                      </button>
                      {logExpanded ? (
                        <ol className="grid gap-1 pl-5 text-[11px] font-bold text-[#7a8596]">
                          {entries.map((entry, index) => (
                            <li key={entry.id} data-review-comment-log-entry>
                              {index + 1}. {entry.description} oleh {entry.actor || "Reviewer"},{" "}
                              {formatCommentTime(entry.createdAt)}
                            </li>
                          ))}
                        </ol>
                      ) : null}

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          data-review-comment-action
                          onClick={() => onToggleResolve(comment)}
                          className="grid h-11 w-11 place-items-center rounded-lg border border-[#c9d3df] bg-white text-[#163754] transition hover:bg-[#f7f9fc] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20"
                          aria-label={comment.resolved ? "Reopen komentar" : "Resolve komentar"}
                          title={comment.resolved ? "Reopen komentar" : "Resolve komentar"}
                        >
                          {comment.resolved ? <RefreshCcw size={15} /> : <Check size={16} />}
                        </button>
                        <button
                          type="button"
                          data-review-comment-action
                          onClick={() => onReply(comment)}
                          className="grid h-11 w-11 place-items-center rounded-lg border border-[#c9d3df] bg-white text-[#163754] transition hover:bg-[#f7f9fc] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20"
                          aria-label="Balas komentar"
                          title="Balas komentar"
                        >
                          <MessageSquare size={15} />
                        </button>
                        <button
                          type="button"
                          data-review-comment-action
                          onClick={() => onEdit(comment)}
                          className="grid h-11 w-11 place-items-center rounded-lg border border-[#c9d3df] bg-white text-[#163754] transition hover:bg-[#f7f9fc] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20"
                          aria-label={comment.resolved ? "Follow up komentar" : "Edit komentar"}
                          title={comment.resolved ? "Follow up komentar" : "Edit komentar"}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          data-review-comment-action
                          onClick={() => onDelete(comment)}
                          className="grid h-11 w-11 place-items-center rounded-lg border border-rose-200 bg-white text-rose-600 transition hover:bg-rose-50 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                          aria-label="Hapus komentar"
                          title="Hapus komentar"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-[#c9d3df] p-3 text-center text-[13px] font-bold text-[#5b6778]">
                Belum ada komentar review.
              </div>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function ReviewCommentDialog({
  state,
  actor,
  text,
  onTextChange,
  onCancel,
  onSave,
}: {
  state: CommentDialogState | null;
  actor: string;
  text: string;
  onTextChange: (value: string) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  if (!state) return null;

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/40 p-[18px]" data-review-ignore>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-comment-dialog-title"
        className="grid w-[min(460px,100%)] gap-3 rounded-[10px] bg-white p-[18px] shadow-[0_22px_54px_rgba(23,32,42,0.24)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="review-comment-dialog-title" className="m-0 text-base font-bold text-[#1c2734]">
              {state.mode === "edit"
                ? "Edit komentar"
                : state.mode === "reply"
                  ? "Balas komentar"
                  : "Tambah komentar"}
            </h2>
            <p className="m-0 mt-1 text-[13px] font-bold text-[#5b6778]">Reviewer: {actor || "-"}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="grid h-9 w-9 place-items-center rounded-md border border-[#c9d3df] bg-white text-[#5b6778] transition hover:bg-[#f7f9fc]"
            aria-label="Tutup komentar"
            title="Tutup komentar"
          >
            <X size={16} />
          </button>
        </div>
        <p className="rounded-lg bg-[#eef2f6] px-2.5 py-2 text-xs font-extrabold text-[#163754]">
          {state.target.targetLabel}
        </p>
        <label className="grid gap-1.5 text-[13px] font-extrabold text-[#1c2734]">
          <span>{state.mode === "reply" ? "Balasan" : "Komentar"} <span className="text-[#b42318]">*</span></span>
          <AutoResizeTextarea
            value={text}
            rows={3}
            onChange={(event) => onTextChange(event.target.value)}
            className="min-h-28 resize-y rounded-md border border-[#c9d3df] px-3 py-2 text-[15px] font-semibold text-[#1c2734] outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/20"
            placeholder="Tulis catatan reviewer"
            autoFocus
            required
          />
        </label>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-10 items-center justify-center rounded-md border border-[#c9d3df] bg-white px-3 text-[13px] font-extrabold text-[#1c2734] transition hover:bg-[#f7f9fc]"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onSave}
            className="inline-flex min-h-10 items-center justify-center rounded-md border border-[#1b4d78] bg-[#1b4d78] px-3 text-[13px] font-extrabold text-white transition hover:bg-[#163754]"
          >
            {state.mode === "reply" ? "Kirim balasan" : "Simpan"}
          </button>
        </div>
      </section>
    </div>
  );
}

function CollaboratorIdentityDialog({
  state,
  name,
  onNameChange,
  onCancel,
  onContinue,
}: {
  state: IdentityDialogState | null;
  name: string;
  onNameChange: (value: string) => void;
  onCancel: () => void;
  onContinue: () => void;
}) {
  if (!state) return null;

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-slate-950/40 px-4" data-review-ignore>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="collaborator-identity-title"
        className="w-full max-w-[504px] rounded-xl border border-slate-200 bg-white p-[18px] shadow-2xl"
        onSubmit={(event) => {
          event.preventDefault();
          onContinue();
        }}
      >
        <h2 id="collaborator-identity-title" className="text-[15px] font-bold text-slate-900">
          Isi nama kolaborator
        </h2>
        <p className="mt-4 text-[13px] font-semibold text-slate-500">
          Nama dipakai untuk presence dan audit log komentar review.
        </p>
        <label className="mt-4 grid gap-1.5 text-xs font-bold text-slate-800">
          <span>Nama <span className="text-red-600">*</span></span>
          <input
            value={name}
            onChange={(event) => onNameChange(event.target.value)}
            placeholder="Nama reviewer / maker"
            className="h-12 rounded-lg border border-slate-400 px-3 text-[15px] font-medium text-slate-950 outline-none placeholder:text-slate-400 focus:border-[#1f5d8a] focus:ring-4 focus:ring-[#1f5d8a]/15"
            autoFocus
          />
        </label>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-11 items-center justify-center rounded-md border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-[#1f5d8a] px-4 text-xs font-bold text-white hover:bg-[#174d74] focus:outline-none focus:ring-2 focus:ring-[#1f5d8a]/25 disabled:cursor-not-allowed disabled:opacity-45"
          >
            Lanjut
          </button>
        </div>
      </form>
    </div>
  );
}

function DraftCommentsDecisionDialog({
  open,
  onRemoveComments,
  onKeepComments,
}: {
  open: boolean;
  onRemoveComments: () => void;
  onKeepComments: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = window.requestAnimationFrame(() => {
      dialogRef.current
        ?.querySelector<HTMLButtonElement>("[data-import-comments-primary]")
        ?.focus();
    });

    return () => {
      window.cancelAnimationFrame(frame);
      previouslyFocused?.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/40 px-4 py-6"
      data-review-ignore
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="draft-comments-dialog-title"
        aria-describedby="draft-comments-dialog-description"
        data-draft-comments-dialog
        className="w-full max-w-[520px] rounded-2xl border border-[#d8e2ec] bg-white p-5 shadow-[0_24px_70px_rgba(15,45,74,0.24)] sm:p-6"
        onKeyDown={(event) => {
          if (event.key !== "Tab") return;
          const buttons = Array.from(
            dialogRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [],
          );
          const first = buttons[0];
          const last = buttons.at(-1);
          if (!first || !last) return;
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }}
      >
        <div className="flex items-start gap-3.5">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#e8f1f8] text-[#1b4d78]">
            <MessageSquare size={19} />
          </span>
          <div className="min-w-0">
            <h2
              id="draft-comments-dialog-title"
              className="text-[17px] font-bold tracking-[-0.01em] text-[#0f2d4a]"
            >
              Comment ditemukan
            </h2>
            <p
              id="draft-comments-dialog-description"
              className="mt-2 text-sm font-medium leading-6 text-[#5b6778]"
            >
              Draft yang akan dimuat mengandung comment. Apakah Anda ingin tetap menyimpan
              comment tersebut di dalam dokumen?
            </p>
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onRemoveComments}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white px-3 text-[13px] font-bold text-rose-700 transition hover:bg-rose-50 focus:outline-none focus:ring-4 focus:ring-rose-100"
          >
            <Trash2 size={15} />
            Hapus Comment
          </button>
          <button
            type="button"
            onClick={onKeepComments}
            data-import-comments-primary
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#1b4d78] bg-[#1b4d78] px-3 text-[13px] font-bold text-white shadow-[0_10px_22px_rgba(27,77,120,0.2)] transition hover:bg-[#163754] focus:outline-none focus:ring-4 focus:ring-[#1b4d78]/15"
          >
            <MessageSquare size={15} />
            Simpan Comment
          </button>
        </div>
      </div>
    </div>
  );
}

function MetadataPanel({
  metadata,
  updateMetadata,
}: {
  metadata: MemoMetadata;
  updateMetadata: (patch: Partial<MemoMetadata>) => void;
}) {
  const { register, reset } = useForm<MemoMetadata>({
    defaultValues: metadata,
  });

  useEffect(() => {
    reset(metadata);
  }, [metadata, reset]);

  function registerField<K extends keyof MemoMetadata>(name: K) {
    const field = register(name);
    return {
      ...field,
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        field.onChange(event);
        const target = event.target;
        const value =
          target instanceof HTMLInputElement && target.type === "checkbox"
            ? target.checked
            : target.value;

        updateMetadata({ [name]: value } as Partial<MemoMetadata>);
      },
    };
  }

  return (
    <Panel>
      <SectionTitle title="Metadata" />
      <div className="mt-5 grid gap-5">
        <div className="grid gap-3 md:grid-cols-2">
          <FieldLabel label="Jenis Implementasi" fieldId="memoType" required>
            <select
              {...registerField("memoType")}
              className="h-10 rounded-md border border-slate-400 bg-white px-3 text-[15px] font-medium text-slate-950 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
            >
              {memoTypes.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
          </FieldLabel>
          <FieldLabel label="Bureau UAT" fieldId="bureau" required>
            <select
              {...registerField("bureau")}
              className="h-10 rounded-md border border-slate-400 bg-white px-3 text-[15px] font-medium text-slate-950 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
            >
              {bureaus.map((bureau) => (
                <option key={bureau}>{bureau}</option>
              ))}
            </select>
          </FieldLabel>
        </div>
        <FieldLabel label="Nama Project" fieldId="projectName" required>
          <input
            {...registerField("projectName")}
            className="h-10 rounded-md border border-slate-400 px-3 text-[15px] font-medium text-slate-950 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
          />
        </FieldLabel>
        <div className="grid gap-2">
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              {...registerField("autoPerihal")}
              className="h-4 w-4 rounded border-slate-400 text-slate-900 focus:ring-slate-900"
            />
            Perihal otomatis
          </label>
          {metadata.autoPerihal ? (
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700">
              {metadata.perihal}
            </div>
          ) : (
            <FieldLabel label="Perihal" fieldId="perihal" required>
              <input
                {...registerField("perihal")}
                className="h-10 rounded-md border border-slate-400 px-3 text-[15px] font-medium text-slate-950 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
              />
            </FieldLabel>
          )}
        </div>
      </div>
    </Panel>
  );
}

function DevelopmentPanel({
  rows,
  updateDraft,
}: {
  rows: DevelopmentRow[];
  updateDraft: DraftUpdater;
}) {
  function setRows(nextRows: DevelopmentRow[], recordHistory = false) {
    updateDraft((draft) => ({ ...draft, developmentRows: nextRows }), recordHistory);
  }

  return (
    <Panel>
      <SectionTitle title="Lingkup Pengembangan" />
      <div className="mt-4">
        <DragDropList
          items={rows}
          onReorder={(nextRows) => setRows(nextRows, true)}
          itemLabel={(_, index) => `lingkup ${index + 1}`}
          renderItem={(row, index) => (
            <div className="grid gap-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-slate-900">Baris {index + 1}</p>
                <button
                  type="button"
                  onClick={() => {
                    const nextRows = rows.filter((item) => item.id !== row.id);
                    setRows(nextRows.length ? nextRows : [createDevelopmentRow()], true);
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50"
                  aria-label="Hapus lingkup"
                >
                  <Trash2 size={15} />
                </button>
              </div>
              <div className="grid items-start gap-3 xl:grid-cols-2">
                <FieldLabel label="Item" fieldId={`development-item-${row.id}`} required asGroup>
                  <RichTextEditor
                    value={row.item}
                    minHeight={48}
                    onChange={(value) =>
                      setRows(rows.map((item) => (item.id === row.id ? { ...item, item: value } : item)))
                    }
                  />
                </FieldLabel>
                <FieldLabel label="Keterangan" fieldId={`development-description-${row.id}`} required asGroup>
                  <RichTextEditor
                    value={row.description}
                    minHeight={48}
                    onChange={(value) =>
                      setRows(
                        rows.map((item) =>
                          item.id === row.id ? { ...item, description: value } : item,
                        ),
                      )
                    }
                  />
                </FieldLabel>
              </div>
            </div>
          )}
        />
      </div>
      <div className="mt-3 flex justify-end">
        <IconButton onClick={() => setRows([...rows, createDevelopmentRow()], true)}>
          <Plus size={16} />
          Row
        </IconButton>
      </div>
    </Panel>
  );
}

function ActivitiesPanel({
  rows,
  updateDraft,
}: {
  rows: ActivityRow[];
  updateDraft: DraftUpdater;
}) {
  function setRows(nextRows: ActivityRow[], recordHistory = false) {
    updateDraft((draft) => ({ ...draft, activities: nextRows }), recordHistory);
  }

  return (
    <Panel>
      <SectionTitle title="Aktivitas Cabang dan Unit Kerja" />
      <div className="mt-4">
        <DragDropList
          items={rows}
          onReorder={(nextRows) => setRows(nextRows, true)}
          itemLabel={(row, index) => row.owner || `aktivitas ${index + 1}`}
          renderItem={(row) => (
            <div className="grid gap-3">
              <div className="grid items-end gap-3 xl:grid-cols-[minmax(220px,1fr)_minmax(180px,0.8fr)_38px]">
                <FieldLabel label="Tanggal" fieldId={`activity-date-${row.id}`} required>
                  <DateRangePicker
                    compact
                    startDate={row.startDate}
                    endDate={row.endDate}
                    dates={row.dates}
                    formatValue={formatActivityDateRangeID}
                    preserveSelectionOnToday
                    onChange={(value) =>
                      setRows(
                        rows.map((item) =>
                          item.id === row.id ? { ...item, ...value } : item,
                        ),
                        true,
                      )
                    }
                  />
                </FieldLabel>
                <FieldLabel label="PIC" fieldId={`activity-owner-${row.id}`} required>
                  <input
                    value={row.owner}
                    onChange={(event) =>
                      setRows(
                        rows.map((item) =>
                          item.id === row.id ? { ...item, owner: event.target.value } : item,
                        ),
                      )
                    }
                    className="h-10 rounded-md border border-slate-400 px-3 text-[15px] font-medium outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
                  />
                </FieldLabel>
                <button
                  type="button"
                  onClick={() => setRows(rows.filter((item) => item.id !== row.id), true)}
                  className="flex h-9 w-9 items-center justify-center rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50"
                  aria-label="Hapus aktivitas"
                >
                  <Trash2 size={15} />
                </button>
              </div>
              <FieldLabel label="Aktivitas" fieldId={`activity-text-${row.id}`} required asGroup>
                <RichTextEditor
                  value={row.activity}
                  minHeight={48}
                  onChange={(value) =>
                    setRows(rows.map((item) => (item.id === row.id ? { ...item, activity: value } : item)))
                  }
                />
              </FieldLabel>
            </div>
          )}
        />
      </div>
      <div className="mt-3 flex justify-end">
        <IconButton onClick={() => setRows([...rows, createActivityRow()], true)}>
          <Plus size={16} />
          Aktivitas
        </IconButton>
      </div>
    </Panel>
  );
}

function CustomSectionPanel({
  section,
  memoType,
  canMoveUp,
  canMoveDown,
  updateSection,
  removeSection,
  moveSection,
}: {
  section: CustomSection;
  memoType: MemoType;
  canMoveUp: boolean;
  canMoveDown: boolean;
  updateSection: (patch: Partial<CustomSection>, recordHistory?: boolean) => void;
  removeSection: () => void;
  moveSection: (direction: -1 | 1) => void;
}) {
  const moveButtonClass =
    "flex h-8 w-8 items-center justify-center rounded-md border border-[#c9d3df] text-[#1b4d78] transition hover:bg-[#eef4fa] disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <Panel className="border-dashed border-[#9fb6cd] bg-[#f8fbfe]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <SectionTitle title={section.title.trim() || "Section Tambahan"} />
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => moveSection(-1)}
            disabled={!canMoveUp}
            className={moveButtonClass}
            aria-label="Pindah section ke atas"
            title="Pindah ke atas"
          >
            <ChevronUp size={15} />
          </button>
          <button
            type="button"
            onClick={() => moveSection(1)}
            disabled={!canMoveDown}
            className={moveButtonClass}
            aria-label="Pindah section ke bawah"
            title="Pindah ke bawah"
          >
            <ChevronDown size={15} />
          </button>
          <button
            type="button"
            onClick={removeSection}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-rose-200 text-rose-600 transition hover:bg-rose-50"
            aria-label="Hapus section tambahan"
            title="Hapus section"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>
      <div className="mt-4 grid gap-3">
        <FieldLabel label="Judul Section" fieldId={`custom-title-${section.id}`} required>
          <input
            value={section.title}
            placeholder="Contoh: Ketentuan Pelaksanaan"
            onChange={(event) => updateSection({ title: event.target.value })}
            className="h-10 rounded-md border border-slate-400 px-3 text-[15px] font-medium outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
          />
        </FieldLabel>
        <FieldLabel label="Posisi Section" fieldId={`custom-position-${section.id}`}>
          <select
            value={section.after}
            onChange={(event) =>
              updateSection(
                { after: event.target.value as CustomSectionAnchor },
                true,
              )
            }
            className="h-10 rounded-md border border-slate-400 bg-white px-3 text-[15px] font-medium text-slate-950 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
          >
            {CUSTOM_SECTION_ANCHORS.map((anchor) => (
              <option key={anchor} value={anchor}>
                {customSectionAnchorLabel(anchor, memoType)}
              </option>
            ))}
          </select>
        </FieldLabel>
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <input
            type="checkbox"
            checked={section.enabled}
            onChange={(event) => updateSection({ enabled: event.target.checked }, true)}
            className="h-4 w-4 rounded border-slate-400 text-slate-900 focus:ring-slate-900"
          />
          Tampilkan Section
        </label>
        <FieldLabel label="Isi Section" fieldId={`custom-content-${section.id}`} required asGroup>
          <RichTextEditor
            value={section.content}
            minHeight={96}
            onChange={(content) => updateSection({ content })}
          />
        </FieldLabel>
      </div>
    </Panel>
  );
}

/**
 * Renders every custom section that is anchored to one boundary between the
 * built-in sections, plus the button that adds a new one at that boundary.
 */
function CustomSectionSlot({
  anchor,
  draft,
  updateDraft,
}: {
  anchor: CustomSectionAnchor;
  draft: MemoDraft;
  updateDraft: DraftUpdater;
}) {
  const sections = draft.customSections.filter((section) => section.after === anchor);
  const positionLabel = customSectionAnchorLabel(anchor, draft.metadata.memoType);

  function updateSection(
    id: string,
    patch: Partial<CustomSection>,
    recordHistory = false,
  ) {
    updateDraft((current) => ({
      ...current,
      customSections: current.customSections.map((section) =>
        section.id === id ? { ...section, ...patch } : section,
      ),
    }), recordHistory);
  }

  return (
    <div className="grid gap-4" data-custom-section-slot={anchor}>
      {sections.map((section, index) => (
        <CustomSectionPanel
          key={section.id}
          section={section}
          memoType={draft.metadata.memoType}
          canMoveUp={index > 0}
          canMoveDown={index < sections.length - 1}
          updateSection={(patch, recordHistory) => updateSection(section.id, patch, recordHistory)}
          removeSection={() =>
            updateDraft((current) => ({
              ...current,
              customSections: current.customSections.filter((item) => item.id !== section.id),
            }), true)
          }
          moveSection={(direction) =>
            updateDraft((current) => ({
              ...current,
              customSections: reorderCustomSection(current.customSections, section.id, direction),
            }), true)
          }
        />
      ))}
      <button
        type="button"
        onClick={() =>
          updateDraft((current) => ({
            ...current,
            customSections: [...current.customSections, createCustomSection({ after: anchor })],
          }), true)
        }
        data-add-custom-section={anchor}
        aria-label={`Tambah section ${positionLabel.toLowerCase()}`}
        title={`Tambah section ${positionLabel.toLowerCase()}`}
        className="flex h-9 items-center justify-center gap-2 rounded-md border border-dashed border-[#9fb6cd] bg-white/70 text-[12px] font-semibold text-[#1b4d78] transition hover:bg-[#eef4fa]"
      >
        <Plus size={14} />
        Tambah Section
      </button>
    </div>
  );
}

function ReferencePanel({
  draft,
  updateDraft,
}: {
  draft: MemoDraft;
  updateDraft: DraftUpdater;
}) {
  return (
    <Panel>
      <SectionTitle title="Referensi" />
      <div className="mt-6 grid gap-4">
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <input
            type="checkbox"
            checked={draft.referenceEnabled}
            onChange={(event) =>
              updateDraft((current) => ({ ...current, referenceEnabled: event.target.checked }))
            }
            className="h-4 w-4 rounded border-slate-400 text-slate-900 focus:ring-slate-900"
          />
          Tampilkan Referensi
        </label>
        {draft.referenceEnabled ? (
          <div className="grid gap-3">
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800">
              Memorandum ini mengacu pada.
            </div>
            <FieldLabel label="Daftar Referensi" fieldId="reference" required asGroup>
              <RichTextEditor
                value={draft.reference}
                minHeight={48}
                onChange={(reference) =>
                  updateDraft((current) => ({
                    ...current,
                    reference,
                  }))
                }
              />
            </FieldLabel>
          </div>
        ) : null}
      </div>
    </Panel>
  );
}

function ContactsPanel({
  draft,
  updateDraft,
}: {
  draft: MemoDraft;
  updateDraft: DraftUpdater;
}) {
  function setRows(contacts: MemoDraft["contacts"], recordHistory = false) {
    updateDraft((current) => ({ ...current, contacts }), recordHistory);
  }

  return (
    <Panel>
      <SectionTitle title="PIC yang Dapat Dihubungi" />
      <div className="mt-4">
        <DragDropList
          items={draft.contacts}
          onReorder={(contacts) => setRows(contacts, true)}
          itemLabel={(contact, index) => contact.name || `PIC ${index + 1}`}
          renderItem={(contact) => (
            <div className="grid gap-3 md:grid-cols-[1fr_1fr_40px]">
              <FieldLabel label="Nama" fieldId={`contact-name-${contact.id}`} required>
                <input
                  value={contact.name}
                  onChange={(event) =>
                    setRows(
                      draft.contacts.map((item) =>
                        item.id === contact.id ? { ...item, name: event.target.value } : item,
                      ),
                    )
                  }
                  className="h-10 rounded-md border border-slate-400 px-3 text-[15px] font-medium outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
                />
              </FieldLabel>
              <FieldLabel label="Email" fieldId={`contact-email-${contact.id}`} required>
                <input
                  value={contact.email}
                  onChange={(event) =>
                    setRows(
                      draft.contacts.map((item) =>
                        item.id === contact.id ? { ...item, email: event.target.value } : item,
                      ),
                    )
                  }
                  className="h-10 rounded-md border border-slate-400 px-3 text-[15px] font-medium outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
                />
              </FieldLabel>
              <button
                type="button"
                onClick={() => setRows(draft.contacts.filter((item) => item.id !== contact.id), true)}
                className="mt-5 flex h-10 w-10 items-center justify-center rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50"
                aria-label="Hapus PIC"
              >
                <Trash2 size={15} />
              </button>
            </div>
          )}
        />
      </div>
      <div className="mt-3 flex justify-end">
        <IconButton
          onClick={() =>
            updateDraft((current) => ({
              ...current,
              contacts: [...current.contacts, createContactRow()],
            }), true)
          }
        >
          <Plus size={16} />
          PIC
        </IconButton>
      </div>
    </Panel>
  );
}

function AttachmentsPanel({
  enabled,
  attachments,
  updateDraft,
}: {
  enabled: boolean;
  attachments: string;
  updateDraft: DraftUpdater;
}) {
  return (
    <Panel>
      <SectionTitle title="Lampiran" />
      <div className="mt-6 grid gap-3">
        <fieldset className="grid gap-2">
          <legend className="text-xs font-medium text-slate-600">Memo memiliki Lampiran?</legend>
          <div className="flex gap-2">
            {[
              ["Tidak", false],
              ["Ya", true],
            ].map(([label, value]) => (
              <label
                key={String(label)}
                className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-400 bg-white px-3 text-sm font-medium text-slate-700"
              >
                <input
                  type="radio"
                  checked={enabled === value}
                  onChange={() =>
                    updateDraft((current) => ({ ...current, attachmentsEnabled: Boolean(value) }))
                  }
                  className="h-4 w-4 border-slate-400 text-slate-900 focus:ring-slate-900"
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        {enabled ? (
          <FieldLabel label="Daftar lampiran" fieldId="attachments">
            <AutoResizeTextarea
              value={attachments}
              rows={2}
              onChange={(event) =>
                updateDraft((current) => ({ ...current, attachments: event.target.value }))
              }
              className="min-h-11 w-full rounded-md border border-slate-400 bg-white px-3 py-2 text-[15px] font-medium text-slate-950 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
            />
          </FieldLabel>
        ) : null}
      </div>
    </Panel>
  );
}

type ScenarioDateGroup = {
  id: string;
  startDate: string;
  endDate: string;
  dates?: string[];
  rows: ScenarioRow[];
};

const SCENARIO_LIST_PREFIX = "scenario-section:";

type ScenarioSectionGroup = {
  id: string;
  marker: string;
  autoMarker: string;
  hasExplicitCode?: boolean;
  title: string;
  rows: ScenarioRow[];
};

function scenarioListId(sectionId: string) {
  return `${SCENARIO_LIST_PREFIX}${sectionId}`;
}

function scenarioDateGroups(rows: ScenarioRow[]) {
  const groups: ScenarioDateGroup[] = [];
  const indexByKey = new Map<string, number>();

  rows.forEach((row) => {
    const key = row.dateGroupId ?? row.id;
    const existingIndex = indexByKey.get(key);

    if (existingIndex !== undefined) {
      groups[existingIndex].rows.push(row);
      return;
    }

    indexByKey.set(key, groups.length);
    groups.push({
      id: row.dateGroupId ?? createId("scenario-date"),
      startDate: row.startDate,
      endDate: row.endDate,
      dates: row.dates,
      rows: [row],
    });
  });

  return groups;
}

function scenarioSectionGroups(
  rows: ScenarioRow[],
  resetPerDate = true,
  globalLabels?: Map<string, string>,
) {
  const sections: ScenarioSectionGroup[] = [];
  const indexByKey = new Map<string, number>();
  const groups = scenarioDateGroups(rows);
  const labels = globalLabels ?? computeScenarioLabels(rows, resetPerDate);
  // Auto letters ignore manual codes so retyping the letter a section would get
  // anyway keeps auto-arrange instead of freezing a duplicate override.
  const autoLabels = computeScenarioLabels(clearManualSectionCodes(rows), resetPerDate);
  let runningIndex = 0;

  groups.forEach((group) => {
    const groupSections: ScenarioSectionGroup[] = [];
    group.rows.forEach((row) => {
      const firstHeading = scenarioHeadingPath(row)[0];
      if (!firstHeading) return;
      const key = firstHeading?.id ?? row.sectionGroupId ?? row.id;
      const existingIndex = indexByKey.get(key);
      if (existingIndex !== undefined) {
        sections[existingIndex].rows.push(row);
        groupSections.push(sections[existingIndex]);
        return;
      }
      const autoIndex = resetPerDate ? groupSections.length : runningIndex;
      const section: ScenarioSectionGroup = {
        id: key,
        marker: labels.get(firstHeading?.id ?? key) ?? alphaIndex(autoIndex),
        autoMarker: autoLabels.get(firstHeading?.id ?? key) ?? alphaIndex(autoIndex),
        hasExplicitCode: Boolean(firstHeading?.code),
        title: firstHeading?.title ?? row.section,
        rows: [row],
      };
      indexByKey.set(key, sections.length);
      sections.push(section);
      groupSections.push(section);
      runningIndex = autoIndex + 1;
    });
  });

  return sections;
}

function clearManualSectionCodes(rows: ScenarioRow[]) {
  return rows.map((row) => {
    const path = scenarioHeadingPath(row);
    if (!path.length) return row;
    return withScenarioHeadingPath(
      row,
      path.map((heading) => ({ id: heading.id, title: heading.title })),
    );
  });
}

function scenarioRowsAreCompletelyEmpty(rows: ScenarioRow[]) {
  return rows.length === 0 || rows.every((row) =>
    !hasText(row.startDate) &&
    !hasText(row.endDate) &&
    !(row.dates ?? []).some(hasText) &&
    !hasText(row.section) &&
    !hasRichText(row.scenario) &&
    !hasRichText(row.expectedResult) &&
    !hasText(row.pic) &&
    !hasRichText(row.notes)
  );
}

function rowHasEditableSectionTitle(section: ScenarioSectionGroup) {
  return section.rows.some((row) => row.sectionTitleEditable === true);
}

function lastDatedGroupAnchor(rows: ScenarioRow[]) {
  let anchor: ScenarioRow | null = null;
  for (const row of rows) {
    const hasDate =
      hasText(row.startDate) ||
      hasText(row.endDate) ||
      (row.dates ?? []).some(hasText);
    if (hasDate) anchor = row;
  }
  return anchor;
}

function importedRowsAreUndated(rows: ScenarioRow[]) {
  return rows.every((row) =>
    !hasText(row.startDate) &&
    !hasText(row.endDate) &&
    !(row.dates ?? []).some(hasText),
  );
}

function bindUndatedImportToExistingDate(
  existingRows: ScenarioRow[],
  importedRows: ScenarioRow[],
) {
  if (!importedRowsAreUndated(importedRows)) return importedRows;
  const anchor = lastDatedGroupAnchor(existingRows);
  if (!anchor) return importedRows;
  return importedRows.map((row) => ({
    ...row,
    dateGroupId: anchor.dateGroupId ?? anchor.id,
    startDate: anchor.startDate,
    endDate: anchor.endDate,
    dates: anchor.dates,
  }));
}

type DeleteSelectionKind = "date" | "section" | "heading" | "scenario";

type DeleteSelectionTarget = {
  kind: DeleteSelectionKind;
  rows: ScenarioRow[];
  parentKey?: string;
};

const noIssues: ValidationIssue[] = [];
const AppendixPanel = memo(function AppendixPanel({
  rows,
  updateDraft,
  validationIssues,
  letterResetPerDate,
  onLetterResetPerDateChange,
}: {
  rows: ScenarioRow[];
  updateDraft: DraftUpdater;
  validationIssues: ValidationIssue[];
  letterResetPerDate: boolean;
  onLetterResetPerDateChange: (value: boolean) => void;
}) {
  const [expandedDetails, setExpandedDetails] = useState<Record<string, boolean>>({});
  const [mountedScenarioEditors, setMountedScenarioEditors] = useState<Record<string, boolean>>({});
  const [scenarioImportError, setScenarioImportError] = useState("");
  const [workbookPreview, setWorkbookPreview] = useState<ScenarioWorkbookPreview | null>(null);
  const [selectedWorkbookSheet, setSelectedWorkbookSheet] = useState("");
  const [bulkPic, setBulkPic] = useState("");
  const [bulkDate, setBulkDate] = useState("");
  const [bulkDeleteMode, setBulkDeleteMode] = useState(false);
  const [selectedDeleteTargets, setSelectedDeleteTargets] = useState<Set<string>>(new Set());
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const scenarioImportInputRef = useRef<HTMLInputElement>(null);
  const [markerDrafts, setMarkerDrafts] = useState<Record<string, string>>({});
  const markerEditCancelRef = useRef(false);
  const scenarioLabels = useMemo(
    () => computeScenarioLabels(rows, letterResetPerDate),
    [rows, letterResetPerDate],
  );
  const autoScenarioLabels = useMemo(
    () => computeScenarioLabels(clearManualSectionCodes(rows), letterResetPerDate),
    [rows, letterResetPerDate],
  );

  function setRows(nextRows: ScenarioRow[], recordHistory = false) {
    updateDraft((draft) => ({ ...draft, appendixScenarios: nextRows }), recordHistory);
  }

  async function handleScenarioImport(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      if (/\.xlsx$/i.test(file.name)) {
        const preview = await importScenarioWorkbook(file);
        setWorkbookPreview(preview);
        setSelectedWorkbookSheet(preview.activeSheetName);
        setScenarioImportError("");
        return;
      }
      const importedRows = importMomScenarioRows(parseJsonStrippingExcelCarriageReturns(await file.text()));
      const boundRows = bindUndatedImportToExistingDate(rows, importedRows);
      setRows(
        scenarioRowsAreCompletelyEmpty(rows) ? boundRows : [...rows, ...boundRows],
        true,
      );
      setScenarioImportError("");
    } catch (error) {
      setScenarioImportError(
        error instanceof Error ? error.message : "File MOM tidak dapat dibaca.",
      );
    } finally {
      event.target.value = "";
    }
  }

  function applyWorkbookImport(sheet: ScenarioWorkbookSheet) {
    const boundRows = bindUndatedImportToExistingDate(rows, sheet.rows);
    setRows(
      scenarioRowsAreCompletelyEmpty(rows) ? boundRows : [...rows, ...boundRows],
      true,
    );
    setExpandedDetails({});
    setMountedScenarioEditors((current) => {
      const next = { ...current };
      sheet.rows.forEach((row) => {
        next[row.id] = false;
      });
      return next;
    });
    setWorkbookPreview(null);
    setSelectedWorkbookSheet("");
    setScenarioImportError("");
  }

  const groups = scenarioDateGroups(rows);

  function scenarioRowsForNode(node: ScenarioHierarchyNode): ScenarioRow[] {
    return [
      ...node.rows,
      ...node.children.flatMap((child) => scenarioRowsForNode(child)),
    ];
  }

  const deleteTargets = new Map<string, DeleteSelectionTarget>();
  const registerDeleteTarget = (
    key: string,
    kind: DeleteSelectionKind,
    targetRows: ScenarioRow[],
    parentKey?: string,
  ) => {
    deleteTargets.set(key, { kind, rows: targetRows, parentKey });
  };

  groups.forEach((group) => {
    const dateKey = `date:${group.id}`;
    registerDeleteTarget(dateKey, "date", group.rows);

    buildScenarioHierarchy(group.rows).rows.forEach((row) => {
      registerDeleteTarget(`scenario:${row.id}`, "scenario", [row], dateKey);
    });

    scenarioSectionGroups(group.rows, letterResetPerDate, scenarioLabels).forEach((section) => {
      const sectionKey = `section:${group.id}:${section.id}`;
      registerDeleteTarget(sectionKey, "section", section.rows, dateKey);
      const sectionNode = buildScenarioHierarchy(section.rows).children.find((node) => node.id === section.id);

      function registerNode(node: ScenarioHierarchyNode, parentKey: string) {
        const nodeKey = `heading:${group.id}:${node.id}`;
        registerDeleteTarget(nodeKey, "heading", scenarioRowsForNode(node), parentKey);
        node.rows.forEach((row) => {
          registerDeleteTarget(`scenario:${row.id}`, "scenario", [row], nodeKey);
        });
        node.children.forEach((child) => registerNode(child, nodeKey));
      }

      if (sectionNode) {
        sectionNode.rows.forEach((row) => {
          registerDeleteTarget(`scenario:${row.id}`, "scenario", [row], sectionKey);
        });
        sectionNode.children.forEach((child) => registerNode(child, sectionKey));
      }
    });
  });

  const selectedDeleteRows = new Set<string>();
  selectedDeleteTargets.forEach((targetKey) => {
    deleteTargets.get(targetKey)?.rows.forEach((row) => selectedDeleteRows.add(row.id));
  });

  function targetAncestors(targetKey: string) {
    const ancestors: string[] = [];
    let parentKey = deleteTargets.get(targetKey)?.parentKey;
    while (parentKey) {
      ancestors.push(parentKey);
      parentKey = deleteTargets.get(parentKey)?.parentKey;
    }
    return ancestors;
  }

  function targetDescendants(targetKey: string) {
    return [...deleteTargets.keys()].filter((candidateKey) => {
      let parentKey = deleteTargets.get(candidateKey)?.parentKey;
      while (parentKey) {
        if (parentKey === targetKey) return true;
        parentKey = deleteTargets.get(parentKey)?.parentKey;
      }
      return false;
    });
  }

  function targetIsCovered(targetKey: string) {
    return selectedDeleteTargets.has(targetKey) || targetAncestors(targetKey).some((key) => selectedDeleteTargets.has(key));
  }

  function toggleDeleteSelection(targetKey: string) {
    const target = deleteTargets.get(targetKey);
    if (!target || !target.rows.length) return;

    setSelectedDeleteTargets((current) => {
      const next = new Set(current);
      const ancestors = targetAncestors(targetKey).filter((key) => next.has(key));

      if (ancestors.length && !next.has(targetKey)) {
        const excludedRows = new Set(target.rows.map((row) => row.id));
        ancestors.forEach((key) => next.delete(key));
        const preservedRows = new Set<string>();
        ancestors.forEach((key) => {
          deleteTargets.get(key)?.rows.forEach((row) => {
            if (!excludedRows.has(row.id)) preservedRows.add(row.id);
          });
        });
        preservedRows.forEach((rowId) => next.add(`scenario:${rowId}`));
        return next;
      }

      if (next.has(targetKey)) {
        next.delete(targetKey);
        targetDescendants(targetKey).forEach((key) => next.delete(key));
        return next;
      }

      next.add(targetKey);
      targetDescendants(targetKey).forEach((key) => next.delete(key));
      return next;
    });
  }

  function deleteCheckbox(
    targetKey: string,
    label: string,
  ) {
    const target = deleteTargets.get(targetKey);
    if (!target) return null;
    return (
      <input
        type="checkbox"
        checked={targetIsCovered(targetKey)}
        onChange={() => toggleDeleteSelection(targetKey)}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
        aria-label={label}
        data-scenario-delete-checkbox
        className="h-4 w-4 shrink-0 rounded border-slate-400 text-[#1b4d78] focus:ring-[#1b4d78]"
      />
    );
  }

  function applyBulkDelete() {
    if (!selectedDeleteRows.size) return;
    const nextRows = rows.filter((row) => !selectedDeleteRows.has(row.id));
    setRows(nextRows.length ? nextRows : [createScenarioRow()], true);
    setExpandedDetails({});
    setMountedScenarioEditors({});
    setSelectedDeleteTargets(new Set());
    setDeleteConfirmOpen(false);
    setBulkDeleteMode(false);
  }

  useEffect(() => {
    function openField(event: Event) {
      const fieldId = (event as CustomEvent<{ fieldId?: string }>).detail?.fieldId;
      if (!fieldId?.startsWith("scenario-")) return;

      const rowId = fieldId.match(/^scenario-(?:date|section|text|expected|pic)-(.+)$/)?.[1];
      const row = rows.find((item) => item.id === rowId) ??
        rows.find((item) =>
          scenarioHeadingPath(item).some((heading) => `scenario-heading-${heading.id}` === fieldId),
        );
      if (!row) return;

      setExpandedDetails((current) => {
        const next = { ...current };
        next[`date:${row.dateGroupId ?? row.id}`] = true;
        const path = scenarioHeadingPath(row);
        const sectionId = path[0]?.id ?? row.sectionGroupId ?? row.id;
        next[`section:${sectionId}`] = true;
        path.forEach((heading) => {
          next[`heading:${heading.id}`] = true;
        });
        next[`scenario:${row.id}`] = true;
        return next;
      });
      setMountedScenarioEditors((current) => ({ ...current, [row.id]: true }));

      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => focusEditorField(fieldId));
      });
    }

    window.addEventListener(FIELD_NAVIGATION_EVENT, openField);
    return () => window.removeEventListener(FIELD_NAVIGATION_EVENT, openField);
  }, [rows]);

  function detailOpen(id: string, initialOpen: boolean) {
    return expandedDetails[id] ?? initialOpen;
  }

  function rememberDetailState(id: string, event: React.SyntheticEvent<HTMLDetailsElement>) {
    const open = event.currentTarget.open;
    setExpandedDetails((current) => current[id] === open ? current : { ...current, [id]: open });
  }

  function setAllDetails(open: boolean) {
    const next: Record<string, boolean> = {};
    groups.forEach((group) => {
      next[`date:${group.id}`] = open;
      scenarioSectionGroups(group.rows, letterResetPerDate, scenarioLabels).forEach((section) => {
        next[`section:${section.id}`] = open;
        section.rows.forEach((row) => {
          next[`scenario:${row.id}`] = open;
        });
      });
    });
    setExpandedDetails(next);
  }

  const allDetailsOpen = groups.length > 0 && groups.every((group) =>
    detailOpen(`date:${group.id}`, true) &&
    scenarioSectionGroups(group.rows, letterResetPerDate, scenarioLabels).every((section) =>
      detailOpen(`section:${section.id}`, true) &&
      section.rows.every((row) =>
        detailOpen(`scenario:${row.id}`, true),
      ),
    ),
  );

  function reorderDateGroups(nextGroups: ScenarioDateGroup[]) {
    setRows(nextGroups.flatMap((group) => group.rows), true);
  }

  function moveSectionAcrossDates(event: DragEndEvent) {
    if (!event.over) return;
    const sourceGroup = groups.find((group) => group.id === event.active.data.current?.listId);
    const targetGroupId = event.over.data.current?.listId === "scenario-dates"
      ? String(event.over.id)
      : String(event.over.data.current?.listId ?? "");
    const targetGroup = groups.find((group) => group.id === targetGroupId);
    const sourceSection = sourceGroup
      ? scenarioSectionGroups(sourceGroup.rows, letterResetPerDate, scenarioLabels).find((section) => section.id === event.active.id)
      : undefined;
    if (!sourceGroup || !targetGroup || !sourceSection) return;

    if (sourceGroup.id === targetGroup.id) {
      const sections = scenarioSectionGroups(sourceGroup.rows, letterResetPerDate, scenarioLabels);
      const from = sections.findIndex((section) => section.id === sourceSection.id);
      const to = sections.findIndex((section) => section.id === event.over?.id);
      if (from < 0 || to < 0 || from === to) return;
      const next = [...sections];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      reorderSections(sourceGroup, next);
      return;
    }

    const movedIds = new Set(sourceSection.rows.map((row) => row.id));
    const remaining = rows.filter((row) => !movedIds.has(row.id));
    const movedRows = clearManualSectionCodes(sourceSection.rows.map((row) => ({
      ...row,
      dateGroupId: targetGroup.id,
      startDate: targetGroup.startDate,
      endDate: targetGroup.endDate,
      dates: targetGroup.dates,
    })));
    const targetSectionId = event.over.data.current?.listId === targetGroup.id
      ? String(event.over.id)
      : "";
    const targetIndex = targetSectionId
      ? remaining.findIndex((row) => (row.sectionGroupId ?? row.id) === targetSectionId)
      : -1;
    const insertAt = targetIndex >= 0
      ? targetIndex
      : remaining.reduce(
          (last, row, index) => (row.dateGroupId === targetGroup.id ? index + 1 : last),
          remaining.length,
        );
    setRows([
      ...remaining.slice(0, insertAt),
      ...movedRows,
      ...remaining.slice(insertAt),
    ], true);
  }

  function moveScenarioAcrossHierarchy(event: DragEndEvent) {
    if (!event.over) return;
    const activeId = String(event.active.id);
    const sourceRow = rows.find((row) => row.id === activeId);
    if (!sourceRow) return;

    const targetRow = rows.find((row) => row.id === String(event.over?.id));
    const overListId = String(event.over.data.current?.listId ?? "");
    const targetSectionId = overListId.startsWith(SCENARIO_LIST_PREFIX)
      ? overListId.slice(SCENARIO_LIST_PREFIX.length)
      : targetRow?.sectionGroupId ?? String(event.over.id);
    let targetGroup: ScenarioDateGroup | undefined;
    let targetSection: ScenarioSectionGroup | undefined;

    for (const group of groups) {
      const sections = scenarioSectionGroups(group.rows, letterResetPerDate, scenarioLabels);
      const section = sections.find((candidate) =>
        candidate.id === targetSectionId || candidate.rows.some((row) => row.id === targetRow?.id),
      );
      if (section) {
        targetGroup = group;
        targetSection = section;
        break;
      }
    }

    if (!targetSection) {
      targetGroup = groups.find((group) =>
        group.id === String(event.over?.id) || group.id === overListId,
      );
      targetSection = targetGroup
        ? scenarioSectionGroups(targetGroup.rows, letterResetPerDate, scenarioLabels)[0]
        : undefined;
    }
    if (!targetGroup || !targetSection) return;

    const sourceSectionId = sourceRow.sectionGroupId ?? sourceRow.id;
    if (sourceSectionId === targetSection.id) {
      const sectionRows = [...targetSection.rows];
      const from = sectionRows.findIndex((row) => row.id === activeId);
      const to = targetRow
        ? sectionRows.findIndex((row) => row.id === targetRow.id)
        : sectionRows.length - 1;
      if (from < 0 || to < 0 || from === to) return;
      const [moved] = sectionRows.splice(from, 1);
      sectionRows.splice(to, 0, moved);
      replaceSectionRows(targetSection, sectionRows);
      return;
    }

    const remaining = rows.filter((row) => row.id !== activeId);
    const movedRow: ScenarioRow = clearManualSectionCodes([{
      ...sourceRow,
      dateGroupId: targetGroup.id,
      sectionGroupId: targetSection.id,
      startDate: targetGroup.startDate,
      endDate: targetGroup.endDate,
      dates: targetGroup.dates,
      section: targetSection.title,
    }])[0];
    const targetIndex = targetRow
      ? remaining.findIndex((row) => row.id === targetRow.id)
      : remaining.reduce(
          (last, row, index) =>
            (row.sectionGroupId ?? row.id) === targetSection.id ? index + 1 : last,
          remaining.length,
        );
    const insertAt = targetIndex >= 0 ? targetIndex : remaining.length;
    setRows([
      ...remaining.slice(0, insertAt),
      movedRow,
      ...remaining.slice(insertAt),
    ], true);
  }

  function moveAppendixItem(event: DragEndEvent) {
    const sourceListId = String(event.active.data.current?.listId ?? "");
    if (sourceListId.startsWith(SCENARIO_LIST_PREFIX)) {
      moveScenarioAcrossHierarchy(event);
      return;
    }
    moveSectionAcrossDates(event);
  }

  function reorderSections(
    group: ScenarioDateGroup,
    nextSections: ScenarioSectionGroup[],
  ) {
    const groupRowIds = new Set(group.rows.map((row) => row.id));
    const reorderedRows = clearManualSectionCodes(nextSections.flatMap((section) => section.rows));
    let inserted = false;
    const nextRows = rows.flatMap((row) => {
      if (!groupRowIds.has(row.id)) return [row];
      if (inserted) return [];
      inserted = true;
      return reorderedRows;
    });
    setRows(nextRows, true);
  }

  function updateGroupDates(group: ScenarioDateGroup, value: DateRangeValue) {
    const ids = new Set(group.rows.map((row) => row.id));
    setRows(
      rows.map((row) =>
        ids.has(row.id)
          ? {
              ...row,
              dateGroupId: group.id,
              startDate: value.startDate,
              endDate: value.endDate,
              dates: value.dates,
            }
          : row,
      ),
      true,
    );
  }

  function replaceGroupRows(group: ScenarioDateGroup, nextGroupRows: ScenarioRow[]) {
    const ids = new Set(group.rows.map((row) => row.id));
    let inserted = false;
    const nextRows = rows.flatMap((row) => {
      if (!ids.has(row.id)) return [row];
      if (inserted) return [];
      inserted = true;
      return nextGroupRows;
    });

    setRows(nextRows.length ? nextRows : [createScenarioRow()], true);
  }

  function replaceSectionRows(section: ScenarioSectionGroup, nextSectionRows: ScenarioRow[]) {
    const ids = new Set(section.rows.map((row) => row.id));
    let inserted = false;
    const nextRows = rows.flatMap((row) => {
      if (!ids.has(row.id)) return [row];
      if (inserted) return [];
      inserted = true;
      return nextSectionRows;
    });

    setRows(nextRows.length ? nextRows : [createScenarioRow()], true);
  }

  function findHierarchyNode(
    hierarchy: ReturnType<typeof buildScenarioHierarchy>,
    path: ScenarioHeading[],
  ) {
    let nodes = hierarchy.children;
    let target: ScenarioHierarchyNode | undefined;
    for (const heading of path) {
      target = nodes.find((node) => node.id === heading.id);
      if (!target) return undefined;
      nodes = target.children;
    }
    return target;
  }

  function scenarioRowForPath(group: ScenarioDateGroup, headingPath: ScenarioHeading[]) {
    return createScenarioRow({
      dateGroupId: group.id,
      headingPath,
      startDate: group.startDate,
      endDate: group.endDate,
      dates: group.dates,
    });
  }

  function expandNewScenario(row: ScenarioRow) {
    setExpandedDetails((current) => ({
      ...current,
      [`scenario:${row.id}`]: true,
    }));
    setMountedScenarioEditors((current) => ({
      ...current,
      [row.id]: true,
    }));
  }

  function updateSectionTitle(section: ScenarioSectionGroup, title: string) {
    setRows(rows.map((row) => {
      const path = scenarioHeadingPath(row);
      if (!path.some((heading) => heading.id === section.id)) return row;
      return withScenarioHeadingPath(
        row,
        path.map((heading) =>
          heading.id === section.id
            ? { ...heading, title }
            : heading,
        ),
      );
    }));
  }

  function commitSectionMarker(section: ScenarioSectionGroup, nextValue: string) {
    const nextCode = normalizeScenarioHeadingCode(nextValue);
    // Only persist an explicit code when it differs from the auto letter. That
    // way retyping "A" (or clearing the field) keeps auto-arrange, while a
    // deliberate different letter becomes a manual override. Changing the
    // letter also re-bases every subbagian/sub-subbagian below it.
    const explicit = nextCode && nextCode !== section.autoMarker ? nextCode : null;
    setRows(setScenarioHeadingCode(rows, section.id, explicit), true);
    setMarkerDrafts((current) => {
      const next = { ...current };
      delete next[section.id];
      return next;
    });
  }

  function commitHeadingMarker(node: ScenarioHierarchyNode, nextValue: string) {
    const parentHeading = node.path.at(-2);
    const parentLabel = parentHeading ? scenarioLabels.get(parentHeading.id) : undefined;
    const autoLabel = autoScenarioLabels.get(node.id) ?? node.label;
    const nextCode = normalizeScenarioHeadingCode(
      nextValue,
      node.depth > 1 ? parentLabel : undefined,
    );
    const explicit = nextCode && nextCode !== autoLabel ? nextCode : null;
    setRows(setScenarioHeadingCode(rows, node.id, explicit), true);
    setMarkerDrafts((current) => {
      const next = { ...current };
      delete next[node.id];
      return next;
    });
  }

  function toggleSectionTitleEditable(section: ScenarioSectionGroup, enabled: boolean) {
    const ids = new Set(section.rows.map((row) => row.id));
    setRows(rows.map((row) =>
      ids.has(row.id) ? { ...row, sectionTitleEditable: enabled ? true : undefined } : row,
    ), true);
  }

  function addScenarioToSection(group: ScenarioDateGroup, section: ScenarioSectionGroup) {
    const hierarchy = buildScenarioHierarchy(section.rows);
    const sectionPath = scenarioHeadingPath(section.rows[0] ?? createScenarioRow({
      sectionGroupId: section.id,
      section: section.title,
    })).slice(0, 1);
    const target = findHierarchyNode(hierarchy, sectionPath);
    const nextRow = scenarioRowForPath(group, sectionPath);

    if (!target) {
      replaceSectionRows(section, [...section.rows, nextRow]);
    } else {
      target.rows.push(nextRow);
      replaceSectionRows(section, flattenScenarioHierarchy(hierarchy));
    }
    expandNewScenario(nextRow);
  }

  function addSectionToGroup(group: ScenarioDateGroup) {
    const hierarchy = buildScenarioHierarchy(group.rows);
    const heading = { id: createId("scenario-heading-1"), title: "" };
    const nextRow = scenarioRowForPath(group, [heading]);

    hierarchy.children.push({
      id: heading.id,
      title: heading.title,
      depth: 1,
      label: "",
      path: [heading],
      rows: [nextRow],
      children: [],
    });

    setExpandedDetails((current) => ({
      ...current,
      [`heading:${heading.id}`]: true,
      [`scenario:${nextRow.id}`]: true,
    }));
    replaceGroupRows(group, flattenScenarioHierarchy(hierarchy));
  }

  function addDateAfterGroup(group: ScenarioDateGroup) {
    const ids = new Set(group.rows.map((row) => row.id));
    let lastIndex = -1;
    rows.forEach((row, index) => {
      if (ids.has(row.id)) lastIndex = index;
    });

    setRows([
      ...rows.slice(0, lastIndex + 1),
      createScenarioRow({ dateGroupId: createId("scenario-date") }),
      ...rows.slice(lastIndex + 1),
    ], true);
  }

  function updateHeadingTitle(headingId: string, title: string) {
    setRows(rows.map((row) => {
      const path = scenarioHeadingPath(row);
      if (!path.some((heading) => heading.id === headingId)) return row;
      return withScenarioHeadingPath(
        row,
        path.map((heading) => heading.id === headingId ? { ...heading, title } : heading),
      );
    }));
  }

  function addScenarioAtPath(
    group: ScenarioDateGroup,
    section: ScenarioSectionGroup,
    headingPath: ScenarioHeading[],
  ) {
    if (!headingPath.length) {
      addRootScenario(group);
      return;
    }

    const hierarchy = buildScenarioHierarchy(section.rows);
    const target = findHierarchyNode(hierarchy, headingPath);
    const nextRow = scenarioRowForPath(group, headingPath);

    if (!target) {
      replaceSectionRows(section, [...section.rows, nextRow]);
    } else {
      target.rows.push(nextRow);
      replaceSectionRows(section, flattenScenarioHierarchy(hierarchy));
    }
    expandNewScenario(nextRow);
  }

  function addChildHeading(
    group: ScenarioDateGroup,
    section: ScenarioSectionGroup,
    parentPath: ScenarioHeading[],
  ) {
    if (parentPath.length >= 3) return;
    const heading = { id: createId(`scenario-heading-${parentPath.length + 1}`), title: "" };
    const nextPath = [...parentPath, heading];
    const nextRow = scenarioRowForPath(group, nextPath);
    const hierarchy = buildScenarioHierarchy(section.rows);
    const parent = findHierarchyNode(hierarchy, parentPath);

    if (!parent) {
      addScenarioAtPath(group, section, nextPath);
      return;
    }

    parent.children.push({
      id: heading.id,
      title: heading.title,
      depth: nextPath.length,
      label: "",
      path: nextPath,
      rows: [nextRow],
      children: [],
    });
    setExpandedDetails((current) => ({
      ...current,
      [`heading:${heading.id}`]: true,
      [`scenario:${nextRow.id}`]: true,
    }));
    replaceSectionRows(section, flattenScenarioHierarchy(hierarchy));
  }

  function replaceNodeRows(node: ScenarioHierarchyNode, nextRows: ScenarioRow[]) {
    const ids = new Set(node.rows.map((row) => row.id));
    let inserted = false;
    const next = rows.flatMap((row) => {
      if (!ids.has(row.id)) return [row];
      if (inserted) return [];
      inserted = true;
      return nextRows;
    });
    setRows(next.length ? next : [createScenarioRow()], true);
  }

  function addRootScenario(group: ScenarioDateGroup) {
    const hierarchy = buildScenarioHierarchy(group.rows);
    const nextRow = scenarioRowForPath(group, []);
    hierarchy.rows.push(nextRow);
    expandNewScenario(nextRow);
    replaceGroupRows(group, flattenScenarioHierarchy(hierarchy));
  }

  function replaceRootRows(group: ScenarioDateGroup, nextRootRows: ScenarioRow[]) {
    const rootRows = buildScenarioHierarchy(group.rows).rows;
    const ids = new Set(rootRows.map((row) => row.id));
    let inserted = false;
    const next = rows.flatMap((row) => {
      if (!ids.has(row.id)) return [row];
      if (inserted) return [];
      inserted = true;
      return nextRootRows;
    });
    setRows(next.length ? next : [createScenarioRow()], true);
  }

  function scenarioEditor(row: ScenarioRow, rowIndex: number) {
    const scenarioOpen = detailOpen(`scenario:${row.id}`, true);
    const editorMounted = mountedScenarioEditors[row.id] ?? (rows.length <= 12);
    const mountEditor = (fieldId: string) => {
      setMountedScenarioEditors((current) => ({ ...current, [row.id]: true }));
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => focusEditorField(fieldId));
      });
    };
    const lightRichField = (
      fieldId: string,
      value: ScenarioRow["scenario"],
      placeholder: string,
    ) => (
      <button
        type="button"
        onClick={() => mountEditor(fieldId)}
        className="min-h-11 rounded-lg border border-slate-400 bg-white px-3 py-2 text-left text-[15px] font-medium leading-[1.35] text-slate-900 outline-none hover:bg-slate-50 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
      >
        <span className="block whitespace-pre-wrap">
          {richTextToPlainText(value) || placeholder}
        </span>
      </button>
    );

    return (
      <details
        open={scenarioOpen}
        onToggle={(event) => rememberDetailState(`scenario:${row.id}`, event)}
        data-scenario-row
        className="rounded-lg border border-slate-200 bg-slate-50"
      >
        <summary data-scenario-header className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b4d78]/25">
          <span className="flex min-w-0 items-center gap-2">
            {bulkDeleteMode ? deleteCheckbox(`scenario:${row.id}`, `Pilih skenario ${rowIndex + 1}`) : null}
            <span>Skenario {rowIndex + 1}</span>
          </span>
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-xs font-medium text-slate-500">{row.pic || "PIC belum diisi"}</span>
            {!bulkDeleteMode ? <button
              type="button"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                const nextRows = rows.filter((item) => item.id !== row.id);
                setRows(nextRows.length ? nextRows : [createScenarioRow()], true);
              }}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
              aria-label="Hapus skenario"
            >
              <Trash2 size={15} />
            </button> : null}
          </span>
        </summary>
        {scenarioOpen ? (
          <div className="grid gap-3 border-t border-slate-200 p-3">
            <div className="scenario-fields grid min-w-0 items-start gap-3">
              <FieldLabel label="Skenario" fieldId={`scenario-text-${row.id}`} required asGroup>
                {editorMounted ? (
                  <RichTextEditor
                    value={row.scenario}
                    minHeight={48}
                    onChange={(value) => setRows(rows.map((item) => item.id === row.id ? { ...item, scenario: value } : item))}
                  />
                ) : lightRichField(`scenario-text-${row.id}`, row.scenario, "Klik untuk edit skenario")}
              </FieldLabel>
              <FieldLabel label="Expected Result" fieldId={`scenario-expected-${row.id}`} required asGroup>
                {editorMounted ? (
                  <RichTextEditor
                    value={row.expectedResult}
                    minHeight={48}
                    onChange={(value) => setRows(rows.map((item) => item.id === row.id ? { ...item, expectedResult: value } : item))}
                  />
                ) : lightRichField(`scenario-expected-${row.id}`, row.expectedResult, "Klik untuk edit hasil")}
              </FieldLabel>
              <FieldLabel label="PIC" fieldId={`scenario-pic-${row.id}`} required>
                <AutoResizeTextarea
                  value={row.pic}
                  rows={2}
                  onChange={(event) => setRows(rows.map((item) => item.id === row.id ? { ...item, pic: event.target.value } : item))}
                  className="min-h-11 rounded-lg border border-slate-400 bg-white px-3 py-2 text-[15px] font-medium outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
                />
              </FieldLabel>
            </div>
          </div>
        ) : null}
      </details>
    );
  }

  // Every surface reads the same label map so an edited letter shows the same
  // way in the editor input, the preview table, and the DOCX table.
  function headingLabel(node: { id: string; label: string }) {
    return scenarioLabels.get(node.id) ?? node.label;
  }

  function nestedHeadingEditor(
    group: ScenarioDateGroup,
    section: ScenarioSectionGroup,
    node: ScenarioHierarchyNode,
  ) {
    const label = headingLabel(node);
    return (
      <section
        data-scenario-heading-level={node.depth}
        className="rounded-lg border border-slate-200 bg-slate-50/70 p-2"
      >
        <details
          open={detailOpen(`heading:${node.id}`, true)}
          onToggle={(event) => rememberDetailState(`heading:${node.id}`, event)}
        >
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-md px-2 py-1.5 text-[13px] font-bold text-[#0f2d4a] hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b4d78]/25">
            <span className="flex min-w-0 items-center gap-2">
              {bulkDeleteMode ? deleteCheckbox(`heading:${group.id}:${node.id}`, `Pilih ${scenarioHeadingName(node.depth).toLowerCase()} ${label}`) : null}
              <span>{scenarioHeadingName(node.depth)} {label}</span>
            </span>
            <span className="text-xs font-semibold text-slate-500">{scenarioRowsForNode(node).length} skenario</span>
          </summary>
          <div className="mt-2 grid gap-3">
            <FieldLabel
              label={scenarioHeadingName(node.depth)}
              fieldId={`scenario-heading-${node.id}`}
              required
            >
              <div className="grid grid-cols-[minmax(72px,auto)_1fr] overflow-hidden rounded-lg border border-slate-300 bg-white focus-within:border-[#1b4d78] focus-within:ring-2 focus-within:ring-[#1b4d78]/15">
                <input
                  value={markerDrafts[node.id] ?? label}
                  aria-label={`${scenarioHeadingName(node.depth)} ${label} huruf`}
                  onChange={(event) =>
                    setMarkerDrafts((current) => ({
                      ...current,
                      [node.id]: event.target.value,
                    }))
                  }
                  onBlur={() => {
                    if (markerEditCancelRef.current) {
                      markerEditCancelRef.current = false;
                      return;
                    }
                    const draft = markerDrafts[node.id];
                    if (draft === undefined) return;
                    commitHeadingMarker(node, draft);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.currentTarget.blur();
                    } else if (event.key === "Escape") {
                      markerEditCancelRef.current = true;
                      setMarkerDrafts((current) => {
                        const next = { ...current };
                        delete next[node.id];
                        return next;
                      });
                      event.currentTarget.blur();
                    }
                  }}
                  className="min-h-10 w-full border-0 border-r border-slate-200 bg-slate-50 px-1.5 text-center text-xs font-bold text-[#0f2d4a] outline-none"
                />
                <AutoResizeTextarea
                  value={node.title}
                  rows={1}
                  onChange={(event) => updateHeadingTitle(node.id, event.target.value)}
                  className="min-h-10 border-0 px-3 py-[11px] text-sm font-medium leading-[18px] outline-none"
                />
              </div>
            </FieldLabel>

            {node.rows.length ? (
              <DragDropList
                items={node.rows}
                onReorder={(nextRows) => replaceNodeRows(node, nextRows)}
                itemLabel={(_, index) => `skenario ${index + 1}`}
                renderItem={scenarioEditor}
              />
            ) : null}

            {node.children.length ? (
              <DragDropList
                items={node.children}
                onReorder={(nextChildren) => {
                  const hierarchy = buildScenarioHierarchy(section.rows);
                  const target = hierarchy.children
                    .flatMap(function walk(item): ScenarioHierarchyNode[] { return [item, ...item.children.flatMap(walk)]; })
                    .find((item) => item.id === node.id);
                  if (!target) return;
                  target.children = nextChildren;
                  replaceSectionRows(section, flattenScenarioHierarchy(hierarchy));
                }}
                itemLabel={(child) => `${scenarioHeadingName(child.depth).toLowerCase()} ${headingLabel(child)}`}
                renderItem={(child) => nestedHeadingEditor(group, section, child)}
              />
            ) : null}

            {!bulkDeleteMode ? (
              <div className="flex flex-wrap justify-end gap-1.5">
                <IconButton
                  aria-label="Tambah skenario"
                  onClick={() => addScenarioAtPath(group, section, node.path)}
                  data-scenario-add={`heading-${node.depth}-scenario`}
                >
                  <Plus size={16} /> Skenario
                </IconButton>
                {node.depth < 3 ? (
                  <IconButton
                    aria-label={`Tambah ${scenarioHeadingName(node.depth + 1).toLowerCase()}`}
                    onClick={() => addChildHeading(group, section, node.path)}
                    data-scenario-add={`heading-${node.depth + 1}`}
                  >
                    <Plus size={16} /> {scenarioHeadingName(node.depth + 1)}
                  </IconButton>
                ) : null}
              </div>
            ) : null}
          </div>
        </details>
      </section>
    );
  }

  return (
    <Panel>
      <SectionTitle
        title="Lampiran Skenario"
        action={(
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center justify-end gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={letterResetPerDate}
                  onChange={(event) => {
                    onLetterResetPerDateChange(event.target.checked);
                    setMarkerDrafts({});
                  }}
                  data-scenario-letter-reset
                  className="h-4 w-4 accent-[#1b4d78]"
                />
                Reset huruf bagian ke A di setiap rentang tanggal
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2" data-review-ignore>
            <input
              ref={scenarioImportInputRef}
              type="file"
              accept="application/json,.json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.xlsx"
              className="hidden"
              onChange={handleScenarioImport}
              data-scenario-import-input
            />
            <a
              href="/template-assets/Template%20Skenario%20untuk%20MEMO_AXM.xlsx"
              download="Template Skenario untuk MEMO_AXM.xlsx"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-[14px] border border-amber-200 bg-amber-50 px-3 text-sm font-semibold text-amber-800 transition hover:bg-amber-100 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              aria-label="Download template skenario XLSX"
              data-scenario-template-download
            >
              <FileDown size={16} />
              Template XLSX
            </a>
            <IconButton
              onClick={() => scenarioImportInputRef.current?.click()}
              disabled={bulkDeleteMode}
              className="h-11"
            >
              <Upload size={16} />
              Import Skenario
            </IconButton>
            <IconButton
              onClick={() => setAllDetails(!allDetailsOpen)}
              disabled={bulkDeleteMode}
              aria-expanded={allDetailsOpen}
              aria-controls="appendix-scenario-groups"
              data-appendix-toggle-all
              className="h-11"
            >
              {allDetailsOpen ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
              {allDetailsOpen ? "Collapse All" : "Expand All"}
            </IconButton>
            <IconButton
              variant={bulkDeleteMode ? "danger" : "secondary"}
              onClick={() => {
                if (!bulkDeleteMode) {
                  setBulkPic(""); setBulkDate("");
                  setBulkDeleteMode(true);
                  setSelectedDeleteTargets(new Set());
                  return;
                }
                if (selectedDeleteRows.size) setDeleteConfirmOpen(true);
              }}
              aria-pressed={bulkDeleteMode}
              disabled={bulkDeleteMode && selectedDeleteRows.size === 0}
              data-appendix-bulk-delete
              className="h-11"
            >
              <Trash2 size={16} />
              {bulkDeleteMode ? `Hapus (${selectedDeleteRows.size})` : "Edit / Hapus"}
            </IconButton>
            {bulkDeleteMode ? (
              <IconButton
                onClick={() => {
                  setBulkDeleteMode(false);
                  setSelectedDeleteTargets(new Set());
                }}
                className="h-11"
                data-appendix-bulk-delete-cancel
              >
                <X size={16} />
                Batal
              </IconButton>
            ) : null}
            </div>
          </div>
        )}
      />
      {scenarioImportError ? (
        <div
          className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800"
          role="alert"
          aria-live="polite"
          data-scenario-import-error
        >
          {scenarioImportError}
        </div>
      ) : null}
      {bulkDeleteMode ? (
        <div
          className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
          role="status"
          aria-live="polite"
          data-appendix-bulk-delete-status
        >
          <span>Pilih baris untuk diedit atau dihapus. Tanggal hanya dapat diubah untuk grup lengkap.</span>
          <input placeholder="PIC baru" aria-label="PIC baru" className="rounded-lg p-2" value={bulkPic} onChange={e => setBulkPic(e.target.value)} />
          <input type="date" aria-label="Tanggal baru" className="rounded-lg p-2" value={bulkDate} onChange={e => setBulkDate(e.target.value)} />
          <button type="button" className="rounded-lg bg-blue-900 p-2 text-white disabled:opacity-40"
            disabled={!selectedDeleteRows.size || (!bulkPic.trim() && !bulkDate) || (!!bulkDate && groups.some(group =>
              group.rows.some(row => selectedDeleteRows.has(row.id)) && !group.rows.every(row => selectedDeleteRows.has(row.id))))}
            onClick={() => {
              setRows(rows.map(row => selectedDeleteRows.has(row.id) ? {...row, pic: bulkPic.trim() || row.pic,
                ...(bulkDate ? {startDate: bulkDate, endDate: bulkDate, dates: [bulkDate]} : {})} : row), true);
              setBulkDeleteMode(false); setSelectedDeleteTargets(new Set());
            }}>Terapkan perubahan</button>
          <span className="font-bold">{selectedDeleteRows.size} skenario dipilih</span>
        </div>
      ) : null}
      <div id="appendix-scenario-groups" className="mt-4">
        <DragDropList
          items={groups}
          onReorder={reorderDateGroups}
          listId="scenario-dates"
          onCrossReorder={moveAppendixItem}
          itemLabel={(_, index) => `tanggal ${index + 1}`}
          renderItem={(group, groupIndex) => (
            <section
              data-scenario-date-group={group.id}
              className="rounded-xl border border-[#c9d3df] bg-[#f7f9fc] p-2"
            >
              <details
                open={detailOpen(`date:${group.id}`, true)}
                onToggle={(event) => rememberDetailState(`date:${group.id}`, event)}
                className="group/date"
              >
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-sm font-bold text-[#0f2d4a] hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b4d78]/25">
                  <span className="flex min-w-0 items-center gap-2">
                    {bulkDeleteMode ? deleteCheckbox(`date:${group.id}`, `Pilih tanggal ${groupIndex + 1}`) : null}
                    <span>Tanggal {groupIndex + 1}</span>
                  </span>
                  <span className="text-xs font-semibold text-[#5b6778]">
                    {formatActivityDateRangeID(group.startDate, group.endDate, group.dates)} · {group.rows.length} skenario
                  </span>
                </summary>
                <div className="mt-2 grid gap-3">
                  <FieldLabel
                    label={`Tanggal ${groupIndex + 1}`}
                    fieldId={`scenario-date-${group.rows[0]?.id}`}
                    required
                  >
                    <DateRangePicker
                      compact
                      startDate={group.startDate}
                      endDate={group.endDate}
                      dates={group.dates}
                      formatValue={formatActivityDateRangeID}
                      preserveSelectionOnToday
                      onChange={(value) => updateGroupDates(group, value)}
                    />
                  </FieldLabel>

                  {buildScenarioHierarchy(group.rows).rows.length ? (
                    <DragDropList
                      items={buildScenarioHierarchy(group.rows).rows}
                      onReorder={(nextRows) => replaceRootRows(group, nextRows)}
                      itemLabel={(_, index) => `skenario ${index + 1}`}
                      renderItem={scenarioEditor}
                    />
                  ) : null}

                  <DragDropList
                    items={scenarioSectionGroups(group.rows, letterResetPerDate, scenarioLabels)}
                    onReorder={(nextSections) => reorderSections(group, nextSections)}
                    listId={group.id}
                    withContext={false}
                    itemLabel={(section) => `bagian ${section.marker}`}
                    renderItem={(section) => {
                      const titleIsRequired = scenarioSectionGroups(group.rows, letterResetPerDate, scenarioLabels).length > 1;
                      const disabledReasonId = `scenario-section-disabled-reason-${section.id}`;
                      const sectionsInDate = scenarioSectionGroups(group.rows, letterResetPerDate, scenarioLabels);
                      const isFirstSectionInDate = sectionsInDate[0]?.id === section.id;
                      const titleEditable = titleIsRequired || rowHasEditableSectionTitle(section);
                      return (
                        <section data-scenario-heading-level="1" className="rounded-xl border border-[#d8e1eb] bg-white p-2">
                          <details
                            open={detailOpen(`section:${section.id}`, true)}
                            onToggle={(event) => rememberDetailState(`section:${section.id}`, event)}
                            className="group/section"
                          >
                            <summary className="grid min-h-11 cursor-pointer list-none grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-lg px-2 py-1.5 text-sm font-bold text-[#0f2d4a] hover:bg-[#f7f9fc] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b4d78]/25">
                              <span className="flex items-center gap-2">
                                {bulkDeleteMode ? deleteCheckbox(`section:${group.id}:${section.id}`, `Pilih bagian ${section.marker}`) : null}
                                <span>Bagian {section.marker}</span>
                              </span>
                              <span className="min-w-0 text-right text-xs font-semibold text-[#5b6778]">
                                <span data-scenario-section-title className="block break-words">
                                  {section.title || (titleIsRequired ? "Belum diberi nama" : "Tidak perlu diisi")}
                                </span>
                                <span data-scenario-section-count className="mt-0.5 block whitespace-nowrap">
                                  {section.rows.length} skenario
                                </span>
                              </span>
                            </summary>
                            <div className="mt-2">
                              <FieldLabel
                                label="Bagian"
                                fieldId={`scenario-section-${section.rows[0]?.id}`}
                                required={titleIsRequired}
                              >
                                <div
                                  className="group/disabled-section relative"
                                  tabIndex={titleEditable ? undefined : 0}
                                  aria-label={titleEditable ? undefined : `Bagian ${section.marker} dinonaktifkan`}
                                  aria-describedby={titleEditable ? undefined : disabledReasonId}
                                  data-scenario-section-disabled={titleEditable ? undefined : "true"}
                                >
                                  <div className={`grid grid-cols-[52px_1fr] overflow-hidden rounded-lg border ${titleEditable ? "border-slate-400 bg-white focus-within:border-slate-900 focus-within:ring-2 focus-within:ring-slate-900/10" : "cursor-not-allowed border-slate-300 bg-slate-100"}`}>
                                    <input
                                      value={markerDrafts[section.id] ?? section.marker}
                                      aria-label={`Bagian ${section.title || section.marker} huruf`}
                                      onChange={(event) =>
                                        setMarkerDrafts((current) => ({
                                          ...current,
                                          [section.id]: event.target.value,
                                        }))
                                      }
                                      onBlur={() => {
                                        if (markerEditCancelRef.current) {
                                          markerEditCancelRef.current = false;
                                          return;
                                        }
                                        const draft = markerDrafts[section.id];
                                        if (draft === undefined) return;
                                        commitSectionMarker(section, draft);
                                      }}
                                      onKeyDown={(event) => {
                                        if (event.key === "Enter") {
                                          event.currentTarget.blur();
                                        } else if (event.key === "Escape") {
                                          markerEditCancelRef.current = true;
                                          setMarkerDrafts((current) => {
                                            const next = { ...current };
                                            delete next[section.id];
                                            return next;
                                          });
                                          event.currentTarget.blur();
                                        }
                                      }}
                                      className="min-h-10 border-0 border-r border-slate-300 bg-slate-50 px-1.5 text-center text-sm font-bold text-[#0f2d4a] outline-none"
                                    />
                                    <AutoResizeTextarea
                                      value={section.title}
                                      rows={1}
                                      disabled={!titleEditable}
                                      aria-describedby={titleEditable ? undefined : disabledReasonId}
                                      onChange={(event) => updateSectionTitle(section, event.target.value)}
                                      className="min-h-10 border-0 px-3 py-[11px] text-[15px] font-medium leading-[18px] outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
                                    />
                                  </div>
                                  {!titleEditable ? (
                                    <span
                                      id={disabledReasonId}
                                      role="tooltip"
                                      className="pointer-events-none absolute bottom-[calc(100%+0.5rem)] left-0 z-20 w-max max-w-[320px] rounded-md bg-[#0f2d4a] px-3 py-2 text-xs font-semibold leading-4 text-white opacity-0 shadow-lg transition-opacity group-hover/disabled-section:opacity-100 group-focus/disabled-section:opacity-100 motion-reduce:transition-none"
                                    >
                                      Tidak perlu diisi jika hanya 1 Bagian/Poin pada Lampiran Skenario Memo
                                    </span>
                                  ) : null}
                                </div>
                                {!titleIsRequired && isFirstSectionInDate ? (
                                  <div className="mt-1.5 flex justify-end">
                                    <button
                                      type="button"
                                      onClick={() => toggleSectionTitleEditable(section, !titleEditable)}
                                      aria-pressed={titleEditable}
                                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                                      data-scenario-section-enable
                                    >
                                      <Pencil size={14} />
                                      {titleEditable ? "Kunci nama bagian" : "Aktifkan nama bagian"}
                                    </button>
                                  </div>
                                ) : null}
                              </FieldLabel>

                              <div className="mt-3">
                                <DragDropList
                                  items={buildScenarioHierarchy(section.rows).children.find((node) => node.id === section.id)?.rows ?? []}
                                  onReorder={(nextSectionRows) => {
                                    const node = buildScenarioHierarchy(section.rows).children.find((item) => item.id === section.id);
                                    if (node) replaceNodeRows(node, nextSectionRows);
                                  }}
                                  listId={scenarioListId(section.id)}
                                  withContext={false}
                                  itemLabel={(_, index) => `skenario ${index + 1}`}
                                  renderItem={(row, rowIndex) => scenarioEditor(row, rowIndex)}
                                />
                              </div>

                            {(() => {
                              const sectionNode = buildScenarioHierarchy(section.rows).children.find((node) => node.id === section.id);
                              if (!sectionNode?.children.length) return null;
                              return (
                                <div className="mt-3">
                                  <DragDropList
                                    items={sectionNode.children}
                                    onReorder={(nextChildren) => {
                                      const hierarchy = buildScenarioHierarchy(section.rows);
                                      const target = hierarchy.children.find((node) => node.id === section.id);
                                      if (!target) return;
                                      target.children = nextChildren;
                                      replaceSectionRows(section, flattenScenarioHierarchy(hierarchy));
                                    }}
                                    itemLabel={(node) => `${scenarioHeadingName(node.depth).toLowerCase()} ${headingLabel(node)}`}
                                    renderItem={(node) => nestedHeadingEditor(group, section, node)}
                                  />
                                </div>
                              );
                            })()}

                            {!bulkDeleteMode ? (
                              <div className="mt-3 flex flex-wrap justify-end gap-1.5">
                                <IconButton
                                  onClick={() => addScenarioToSection(group, section)}
                                  data-scenario-add="section-scenario"
                                >
                                  <Plus size={16} />
                                  Skenario
                                </IconButton>
                                <IconButton
                                  aria-label="Tambah subbagian"
                                  onClick={() => {
                                    const path = scenarioHeadingPath(section.rows[0] ?? createScenarioRow()).slice(0, 1);
                                    addChildHeading(group, section, path);
                                  }}
                                  data-scenario-add="section-subbagian"
                                >
                                  <Plus size={16} /> Subbagian
                                </IconButton>
                              </div>
                            ) : null}
                          </div>
                        </details>
                      </section>
                      );
                    }}
                  />

                  {!bulkDeleteMode ? (
                    <div className="flex flex-wrap gap-2">
                      <IconButton onClick={() => addDateAfterGroup(group)} data-scenario-add="date-date">
                        <Plus size={16} />
                        Tanggal
                      </IconButton>
                      <IconButton onClick={() => addSectionToGroup(group)} data-scenario-add="date-section">
                        <Plus size={16} />
                        Bagian
                      </IconButton>
                      <IconButton
                        aria-label="Tambah skenario tanpa bagian"
                        onClick={() => addRootScenario(group)}
                        data-scenario-add="date-scenario"
                      >
                        <Plus size={16} /> Skenario
                      </IconButton>
                    </div>
                  ) : null}
                </div>
              </details>
            </section>
          )}
        />
      </div>
      {validationIssues.length ? (
        <div
          className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
          role="alert"
          aria-live="polite"
          data-validation-panel
        >
          <p className="font-bold">Generate Docx ditahan. Field mandatory berikut masih kosong:</p>
          <ul className="mt-2 grid gap-1">
            {validationIssues.map((issue) => (
              <li key={issue.id} data-validation-issue-id={issue.id}><button type="button" className="text-left hover:underline" onClick={() => jumpToValidationIssue([issue])}>- {issue.label}</button></li>
            ))}
          </ul>
        </div>
      ) : null}
      {deleteConfirmOpen ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDeleteConfirmOpen(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="appendix-delete-title"
            data-appendix-delete-confirm
          >
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-rose-50 text-rose-600">
                <Trash2 size={18} />
              </span>
              <div>
                <h2 id="appendix-delete-title" className="text-base font-bold text-slate-950">Hapus skenario terpilih?</h2>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  {selectedDeleteRows.size} skenario akan dihapus dari lampiran. Tindakan ini tidak dapat dibatalkan.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <IconButton
                onClick={() => setDeleteConfirmOpen(false)}
                data-appendix-delete-cancel
              >
                Batal
              </IconButton>
              <IconButton
                variant="danger"
                onClick={applyBulkDelete}
                data-appendix-delete-confirm-action
              >
                <Trash2 size={15} />
                Hapus permanen
              </IconButton>
            </div>
          </div>
        </div>
      ) : null}
      <ScenarioImportDialog
        preview={workbookPreview}
        selectedSheetName={selectedWorkbookSheet}
        onSelectSheet={setSelectedWorkbookSheet}
        onCancel={() => {
          setWorkbookPreview(null);
          setSelectedWorkbookSheet("");
        }}
        onImport={applyWorkbookImport}
      />
    </Panel>
  );
});

export function MemoBuilderApp() {
  const appRootRef = useRef<HTMLElement>(null);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editControlKeysRef = useRef(new WeakMap<HTMLElement, string>());
  const editControlIndexRef = useRef(0);
  const [isExporting, setIsExporting] = useState(false);
  const [isImportingDraft, setIsImportingDraft] = useState(false);
  const [draftFileError, setDraftFileError] = useState("");
  const [exportError, setExportError] = useState("");
  const [pendingDraftImport, setPendingDraftImport] = useState<MemoDraft | null>(null);
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [replacement, setReplacement] = useState<MemoDraft | null>(null);
  const [removeItem, setRemoveItem] = useState<AutosavedDraft | null>(null);
  const [historyItems, setHistoryItems] = useState<AutosavedDraft[] | null>(null);
  const [showIssues, setShowIssues] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [commentMode, setCommentMode] = useState(false);
  const [commentDialog, setCommentDialog] = useState<CommentDialogState | null>(null);
  const [commentText, setCommentText] = useState("");
  const [collaboratorName, setCollaboratorName] = useState("");
  const [identityLoaded, setIdentityLoaded] = useState(false);
  const [identityDialog, setIdentityDialog] = useState<IdentityDialogState | null>(null);
  const [identityInput, setIdentityInput] = useState("");
  const [powerAppsContext, setPowerAppsContext] = useState<PowerAppsLaunchContext | null>(null);
  const [requestedRoomId, setRequestedRoomId] = useState("");
  const [fitPreview, setFitPreview] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  const [editorPanePercent, setEditorPanePercent] = useState(40);
  const [hasDraftContent, setHasDraftContent] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [recoveryCandidate, setRecoveryCandidate] = useState<AutosavedDraft | null>(null);
  const [recoveryChecked, setRecoveryChecked] = useState(false);
  const draft = useMemoDraftStore((state) => state.draft);
  const hasLoaded = useMemoDraftStore((state) => state.hasLoaded);
  useEffect(() => {
    const pane = previewRef.current;
    if (!pane) return;
    const observer = new ResizeObserver(([entry]) => {
      pane.style.setProperty("--sheet-scale", String(Math.min(1, entry.contentRect.width / 1144)));
    });
    observer.observe(pane);
    return () => observer.disconnect();
  }, [hasLoaded]);
  const localDraftError = useMemoDraftStore((state) => state.error);
  const updateDraft = useMemoDraftStore((state) => state.updateDraft);
  const updateMetadata = useMemoDraftStore((state) => state.updateMetadata);
  const replaceDraft = useMemoDraftStore((state) => state.replaceDraft);
  const initializeFreshDraft = useMemoDraftStore((state) => state.initializeFreshDraft);
  const importDraft = useMemoDraftStore((state) => state.importDraft);
  const resetDraft = useMemoDraftStore((state) => state.resetDraft);
  const undo = useMemoDraftStore((state) => state.undo);
  const beginEditSession = useMemoDraftStore((state) => state.beginEditSession);
  const commitEditSession = useMemoDraftStore((state) => state.commitEditSession);
  const hasActiveEditChanges = useMemoDraftStore(
    (state) => state.hasActiveEditChanges,
  );
  const collaboration = useMemoCollaboration(
    draft,
    replaceDraft,
    collaboratorName,
    powerAppsContext,
  );

  const changeLetterReset = useCallback((value: boolean) => {
    updateDraft(current => ({
      ...current,
      scenarioLetterResetPerDate: value,
      appendixScenarios: value ? clearManualSectionCodes(current.appendixScenarios) : current.appendixScenarios,
    }), true);
  }, [updateDraft]);
  const validationIssues = useMemo(() => validateMemoDraft(draft), [draft]);
  const pages = useMemo(() => paginateMemoDraft(draft), [draft]);

  useEffect(() => {
    initializeFreshDraft();
  }, [initializeFreshDraft]);

  useEffect(() => {
    // A room link opens a shared draft, so a local recovery prompt would race
    // with the join flow and restore unrelated solo work. Reading storage and
    // opening the dialog in a deferred task keeps hydration markup identical.
    const timer = window.setTimeout(() => {
      const hasRoomParam = new URL(window.location.href).searchParams.get("room")?.trim();
      if (!hasRoomParam) {
        const candidate = readAutosavedDraft();
        if (candidate) setRecoveryCandidate(candidate);
      }
      setRecoveryChecked(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useLeaveGuard({
    enabled: hasLoaded && recoveryChecked && !requestedRoomId && !collaboration.active && !recoveryCandidate,
    shouldWarn: () => hasMeaningfulDraftContent(draft),
    onBeforeWarn: () => writeAutosavedDraft(draft),
  });

  const storageFailed = useDraftAutosave(draft, {
    enabled: hasLoaded && !requestedRoomId && recoveryChecked && !recoveryCandidate && !collaboration.active,
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setHasDraftContent(hasMeaningfulDraftContent(draft));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [draft]);

  useEffect(() => {
    document.title = hasDraftContent && !collaboration.active
      ? "• Memo Generator"
      : "Memo Generator";
  }, [hasDraftContent, collaboration.active]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const currentUrl = new URL(window.location.href);
      const launchContext = powerAppsLaunchContextFromUrl(currentUrl);
      setRequestedRoomId(currentUrl.searchParams.get("room") ?? "");
      setPowerAppsContext(launchContext);
      if (launchContext) {
        currentUrl.searchParams.delete("source");
        currentUrl.searchParams.delete("pa_name");
        currentUrl.searchParams.delete("pa_oid");
        window.history.replaceState(window.history.state, "", currentUrl.toString());
        setCollaboratorName(launchContext.name);
        setIdentityLoaded(true);
        return;
      }
      const identity = getStoredCollaboratorIdentity();
      setCollaboratorName(identity?.name ?? "");
      setIdentityLoaded(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!identityLoaded || collaboratorName.trim() || identityDialog) return;
    const timer = window.setTimeout(() => {
      const roomId = new URL(window.location.href).searchParams.get("room");
      if (roomId && !isPowerAppsRoomId(roomId)) {
        setIdentityInput("");
        setIdentityDialog({ action: "join-collab" });
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [collaboratorName, identityDialog, identityLoaded]);

  useEffect(() => {
    document.body.classList.toggle("is-review-commenting", commentMode);
    return () => document.body.classList.remove("is-review-commenting");
  }, [commentMode]);

  useEffect(() => {
    const handleUndo = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== "z" ||
        (!event.ctrlKey && !event.metaKey) ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target;
      const nativeInputTypes = new Set([
        "text",
        "search",
        "email",
        "url",
        "tel",
        "password",
        "number",
        "date",
        "datetime-local",
        "month",
        "time",
        "week",
      ]);
      const usesNativeUndo =
        (target instanceof HTMLInputElement && nativeInputTypes.has(target.type)) ||
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLElement &&
          (target.isContentEditable || target.closest(".ProseMirror")));
      if (usesNativeUndo && hasActiveEditChanges()) {
        return;
      }

      event.preventDefault();
      undo();
    };

    window.addEventListener("keydown", handleUndo);
    return () => window.removeEventListener("keydown", handleUndo);
  }, [hasActiveEditChanges, undo]);

  function editControlFromTarget(target: EventTarget | null) {
    if (!(target instanceof HTMLElement)) return null;
    return target.closest<HTMLElement>(
      'input:not([type="file"]), textarea, select, .ProseMirror',
    );
  }

  function editKeyForControl(control: HTMLElement) {
    const existing = editControlKeysRef.current.get(control);
    if (existing) return existing;

    const fieldId = control.closest<HTMLElement>("[data-field-id]")?.dataset.fieldId;
    const key = fieldId
      ? `${fieldId}:${control.tagName.toLowerCase()}`
      : `editable-${++editControlIndexRef.current}`;
    editControlKeysRef.current.set(control, key);
    return key;
  }

  function handleEditFocus(event: React.FocusEvent<HTMLElement>) {
    const control = editControlFromTarget(event.target);
    if (control) beginEditSession(editKeyForControl(control));
  }

  function handleEditBlur(event: React.FocusEvent<HTMLElement>) {
    const control = editControlFromTarget(event.target);
    if (!control) return;
    const key = editKeyForControl(control);
    queueMicrotask(() => commitEditSession(key));
  }

  function snapshot() {
    if (!collaboration.active && !writeAutosavedDraft(draft, true)) {
      setDraftFileError("Cadangan lokal gagal. Simpan JSON dan periksa ruang penyimpanan.");
      return false;
    }
    return true;
  }

  function saveDraftData() {
    snapshot();
    downloadBlob(
      new Blob([JSON.stringify(draft, null, 2)], { type: "application/json" }),
      `${safeFilePart(draft.metadata.projectName)}_MEMO.json`,
    );
  }

  function performResetDraft() {
    setHistoryItems(null);
    resetDraft();
    clearAutosavedDraft();
    setResetDialogOpen(false);
    setShowIssues(false);
    setDraftFileError("");
    setExportError("");
  }

  function requestResetDraft() {
    if (!collaboration.active && !hasMeaningfulDraftContent(draft)) {
      performResetDraft();
      return;
    }
    setResetDialogOpen(true);
  }

  function restoreRecoveredDraft() {
    if (!recoveryCandidate) return;
    writeAutosavedDraft(recoveryCandidate.draft);
    replaceDraft(recoveryCandidate.draft, "loaded");
    setRecoveryCandidate(null);
    setShowIssues(false);
    setDraftFileError("");
    setExportError("");
  }

  function discardRecoveredDraft() {
    clearAutosavedDraft();
    setRecoveryCandidate(null);
  }

  function requestImport(nextDraft: MemoDraft) {
    if (collaboration.active || hasMeaningfulDraftContent(useMemoDraftStore.getState().draft)) {
      setReplacement(nextDraft);
    } else acceptImport(nextDraft);
  }

  function acceptImport(nextDraft: MemoDraft) {
    setReplacement(null);
    if (nextDraft.reviewComments.length) setPendingDraftImport(nextDraft);
    else completeDraftImport(nextDraft);
  }

  function completeDraftImport(nextDraft: MemoDraft) {
    if (!snapshot()) { setPendingDraftImport(null); return; }
    setHistoryItems(null);
    importDraft(nextDraft);
    setPendingDraftImport(null);
    setShowIssues(false);
    setDraftFileError("");
  }

  function removeCommentsFromPendingDraft() {
    if (!pendingDraftImport) return;
    completeDraftImport({
      ...pendingDraftImport,
      reviewComments: [],
      reviewAuditLog: pendingDraftImport.reviewAuditLog.filter(
        (entry) => entry.action === "collaboration-started",
      ),
    });
  }

  async function handleImport(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsImportingDraft(true);
    try {
      const text = await file.text();
      const payload = parseJsonStrippingExcelCarriageReturns(text) as Record<string, unknown>;
      const record = (value: unknown): value is Record<string, unknown> =>
        !!value && typeof value === "object" && !Array.isArray(value);
      if (!record(payload)) throw new Error("File bukan draft Memo atau MOM.");
      const metadata = payload.metadata;
      const memo = record(metadata) &&
        ["projectName", "memoType", "perihal", "bureau"].some(key => key in metadata);
      const scenarios = payload.appendixScenarios;
      const validRows = (rows: unknown, keys: string[]) => Array.isArray(rows) && rows.length > 0 &&
        rows.every(row => record(row) && keys.some(key => key in row));
      const appendix = validRows(scenarios, ["scenario", "expectedResult"]);
      const mom = ["projectName","project","namaProject"].some(key => typeof payload[key] === "string") ||
        ["scenarios","items","agenda"].some(key => validRows(payload[key], ["scenario","skenario","activity","aktivitas"]));
      if ((!memo && !appendix && !mom) || (scenarios !== undefined && !Array.isArray(scenarios))) {
        throw new Error("Struktur JSON tidak dikenali. Pilih draft Memo atau MOM.");
      }
      const mapped = memo || appendix ? payload : generateMomJsonToMemoDraft(payload);
      setDraftFileError("");
      requestImport(normalizeMemoDraft(mapped as Partial<MemoDraft>));

    } catch (error) {
      setDraftFileError(
        error instanceof Error ? error.message : "File draft tidak dapat dibaca.",
      );
    } finally {
      setIsImportingDraft(false);
      event.target.value = "";
    }
  }

  async function exportDocx() {
    const issues = validationIssues;
    setShowIssues(true);
    if (issues.length) {
      window.requestAnimationFrame(() => jumpToValidationIssue(issues));
      return;
    }

    setIsExporting(true);
    setExportError("");
    try {
      const { generateMemoDocxBlob, memoDocxFileName } = await import("@/docx/generateDocx");
      const blob = await generateMemoDocxBlob(draft);
      downloadBlob(blob, memoDocxFileName(draft));
      setShowIssues(false);
    } catch (error) {
      setExportError(
        error instanceof Error ? error.message : "Dokumen Word gagal dibuat.",
      );
    } finally {
      setIsExporting(false);
    }
  }

  function openCommentDialog(target: ReviewTarget) {
    setReviewOpen(true);
    setCommentText("");
    setCommentDialog({ mode: "add", target });
  }

  function openEditComment(comment: ReviewComment) {
    setReviewOpen(true);
    setCommentMode(false);
    setCommentText(comment.text);
    setCommentDialog({
      mode: "edit",
      commentId: comment.id,
      target: {
        type: comment.type,
        targetId: comment.targetId,
        targetLabel: comment.targetLabel,
        path: comment.path,
      },
    });
  }

  function openReplyComment(comment: ReviewComment) {
    setReviewOpen(true);
    setCommentMode(false);
    setCommentText("");
    setCommentDialog({
      mode: "reply",
      commentId: comment.id,
      target: {
        type: comment.type,
        targetId: comment.targetId,
        targetLabel: comment.targetLabel,
        path: comment.path,
      },
    });
  }

  function handleReviewTargetClick(event: React.MouseEvent<HTMLElement>) {
    if (!commentMode || !appRootRef.current) return;
    const element = event.target instanceof HTMLElement ? event.target : null;
    if (!element || element.closest("[data-review-ignore]")) return;

    const target = reviewTargetFromElement(element, appRootRef.current);
    if (!target) return;

    event.preventDefault();
    event.stopPropagation();
    openCommentDialog(target);
  }

  function navigatePreviewField(fieldId: string) {
    const focused = focusEditorField(fieldId);
    window.dispatchEvent(new CustomEvent(FIELD_NAVIGATION_EVENT, { detail: { fieldId } }));
    return focused;
  }

  function createAuditEntry(
    action: ReviewAuditAction,
    actor: string,
    description: string,
    options: { commentId?: string; targetLabel?: string } = {},
  ): ReviewAuditLogEntry {
    return {
      id: createId("audit"),
      action,
      actor,
      description,
      commentId: options.commentId,
      targetLabel: options.targetLabel,
      createdAt: new Date().toISOString(),
    };
  }

  function updateReviewState(
    updater: (state: {
      comments: ReviewComment[];
      auditLog: ReviewAuditLogEntry[];
    }) => {
      comments: ReviewComment[];
      auditLog: ReviewAuditLogEntry[];
    },
    recordHistory = false,
  ) {
    updateDraft((current) => {
      const next = updater({
        comments: current.reviewComments ?? [],
        auditLog: current.reviewAuditLog ?? [],
      });
      return {
        ...current,
        reviewComments: next.comments,
        reviewAuditLog: next.auditLog,
      };
    }, recordHistory);
  }

  function appendAuditEntry(entry: ReviewAuditLogEntry) {
    updateReviewState(({ comments, auditLog }) => ({
      comments,
      auditLog: [...auditLog, entry],
    }));
  }

  function startCollaboration(name: string) {
    appendAuditEntry(createAuditEntry(
      "collaboration-started",
      name,
      "memulai kolaborasi",
    ));
    collaboration.start(name);
  }

  function requestStartCollaboration() {
    if (collaboratorName.trim()) {
      startCollaboration(collaboratorName.trim());
      return;
    }
    setIdentityInput("");
    setIdentityDialog({ action: "start-collab" });
  }

  function requestToggleCommentMode() {
    setReviewOpen(true);
    if (commentMode) {
      setCommentMode(false);
      return;
    }
    if (collaboratorName.trim()) {
      setCommentMode(true);
      return;
    }
    setIdentityInput("");
    setIdentityDialog({ action: "add-comment" });
  }

  function continueIdentityDialog() {
    if (!identityDialog) return;
    const cleanName = identityInput.trim();
    if (!cleanName) return;

    saveCollaboratorIdentity(cleanName);
    setCollaboratorName(cleanName);

    if (identityDialog.action === "start-collab") {
      startCollaboration(cleanName);
    } else if (identityDialog.action === "add-comment") {
      setReviewOpen(true);
      setCommentMode(true);
    }

    setIdentityDialog(null);
    setIdentityInput("");
  }

  function cancelIdentityDialog() {
    if (identityDialog?.action === "join-collab") {
      collaboration.leave();
      setRequestedRoomId("");
    }
    setIdentityDialog(null);
    setIdentityInput("");
  }

  function saveReviewComment() {
    if (!commentDialog) return;

    const author = collaboratorName.trim();
    const text = commentText.trim();
    if (!author || !text) return;

    const now = new Date().toISOString();

    updateReviewState(({ comments, auditLog }) => {
      if (commentDialog.mode === "edit" && commentDialog.commentId) {
        return {
          comments: comments.map((comment) =>
          comment.id === commentDialog.commentId
            ? {
                ...comment,
                ...commentDialog.target,
                text,
                resolved: false,
                updatedAt: now,
              }
            : comment,
          ),
          auditLog: [
            ...auditLog,
            createAuditEntry(
              "comment-edited",
              author,
              `mengedit komentar pada ${commentDialog.target.targetLabel}`,
              {
                commentId: commentDialog.commentId,
                targetLabel: commentDialog.target.targetLabel,
              },
            ),
          ],
        };
      }

      if (commentDialog.mode === "reply" && commentDialog.commentId) {
        return {
          comments: comments.map((comment) =>
            comment.id === commentDialog.commentId
              ? {
                  ...comment,
                  resolved: false,
                  updatedAt: now,
                  replies: [
                    ...comment.replies,
                    {
                      id: createId("reply"),
                      author,
                      text,
                      createdAt: now,
                    },
                  ],
                }
              : comment,
          ),
          auditLog: [
            ...auditLog,
            createAuditEntry(
              "comment-replied",
              author,
              `membalas komentar pada ${commentDialog.target.targetLabel}`,
              {
                commentId: commentDialog.commentId,
                targetLabel: commentDialog.target.targetLabel,
              },
            ),
          ],
        };
      }

      const commentId = createId("comment");
      return {
        comments: [
          ...comments,
          {
            id: commentId,
            ...commentDialog.target,
            author,
            text,
            resolved: false,
            createdAt: now,
            updatedAt: now,
            replies: [],
          },
        ],
        auditLog: [
          ...auditLog,
          createAuditEntry(
            "comment-created",
            author,
            `menambahkan komentar pada ${commentDialog.target.targetLabel}`,
            {
              commentId,
              targetLabel: commentDialog.target.targetLabel,
            },
          ),
        ],
      };
    });

    setCommentDialog(null);
    setCommentMode(false);
    setReviewOpen(true);
  }

  function toggleResolveComment(comment: ReviewComment) {
    const now = new Date().toISOString();
    const nextResolved = !comment.resolved;
    updateReviewState(({ comments, auditLog }) => ({
      comments: comments.map((item) =>
        item.id === comment.id
          ? { ...item, resolved: nextResolved, updatedAt: now }
          : item,
      ),
      auditLog: [
        ...auditLog,
        createAuditEntry(
          nextResolved ? "comment-resolved" : "comment-reopened",
          collaboratorName,
          `${nextResolved ? "menyelesaikan" : "membuka kembali"} komentar pada ${comment.targetLabel}`,
          { commentId: comment.id, targetLabel: comment.targetLabel },
        ),
      ],
    }));
  }

  function deleteReviewComment(comment: ReviewComment) {
    updateReviewState(
      ({ comments, auditLog }) => ({
        comments: comments.filter((item) => item.id !== comment.id),
        auditLog: [
          ...auditLog,
          createAuditEntry(
            "comment-deleted",
            collaboratorName,
            `menghapus komentar pada ${comment.targetLabel}`,
            { commentId: comment.id, targetLabel: comment.targetLabel },
          ),
        ],
      }),
      true,
    );
  }

  const unresolvedReviewCount = (draft.reviewComments ?? []).filter((comment) => !comment.resolved).length;
  const powerAppsAccessRequired =
    identityLoaded && isPowerAppsRoomId(requestedRoomId) && !powerAppsContext;

  if (!hasLoaded) {
    return (
      <main className="grid min-h-dvh place-items-center" data-suite-ui>
        <div className="rounded-[22px] border border-[#c9d3df] bg-white px-5 py-4 text-sm font-medium text-[#5b6778] shadow-[0_18px_40px_rgba(31,45,61,0.08)]">
          Memuat draft lokal...
        </div>
      </main>
    );
  }

  if (powerAppsAccessRequired) {
    return (
      <main className="grid min-h-dvh place-items-center bg-slate-100 px-4" data-suite-ui>
        <section className="w-full max-w-xl rounded-2xl border border-[#c9d3df] bg-white p-7 shadow-[0_20px_55px_rgba(31,45,61,0.12)]">
          <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#0A67B1]">
            Microsoft 365 collaboration
          </p>
          <h1 className="mt-2 text-2xl font-bold text-[#0f2d4a]">
            Buka room ini melalui Power Apps
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Room berawalan <strong>m365_</strong> memakai nama akun Microsoft dari portal.
            Buka portal terlebih dahulu agar nama kolaborator diisi otomatis.
          </p>
          <a
            href={powerAppsPortalRoomLink(requestedRoomId)}
            className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#0A67B1] px-5 text-sm font-bold text-white transition hover:bg-[#084f88]"
          >
            Buka Memo Generator
          </a>
          <p className="mt-5 text-xs leading-5 text-slate-500">
            Tautan langsung tanpa room Microsoft tetap menggunakan mode bebas dan nama manual seperti sebelumnya.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main
      ref={appRootRef}
      onClickCapture={handleReviewTargetClick}
      onFocusCapture={handleEditFocus}
      onBlurCapture={handleEditBlur}
      className="min-h-dvh bg-slate-100 text-slate-950"
      data-suite-ui
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={handleImport}
        data-draft-import-input
      />
      <header className="sticky z-30 border-b border-[#d8e2ec] bg-white/95 backdrop-blur">
        <div className="flex w-full flex-col gap-3 px-4 py-3 xl:flex-row xl:items-center xl:justify-between xl:px-6">
          <div>
            <h1 className="text-[32px] font-bold leading-tight tracking-tight text-[#0f2d4a]">Memo Generator</h1>
            <p className="hidden">
              {draft.metadata.perihal} - {pages.length} preview pages -{" "}
              {" "}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2" data-review-ignore>
            {COLLABORATION_DISABLED ? null : (
              <CollaborationPanel
                collaboration={collaboration}
                onStart={requestStartCollaboration}
              />
            )}
            {hasDraftContent && !collaboration.active ? (
              <SyncPill
                label="Belum dibagikan"
                tone="syncing"
                title="Draft ini belum dibagikan lewat collab. Menutup tab akan meminta konfirmasi."
                unsaved
              />
            ) : null}
            <AppleToolbarButton onClick={saveDraftData}>
              <FileJson size={16} />
              Save
            </AppleToolbarButton>
            <AppleToolbarButton
              onClick={() => fileInputRef.current?.click()}
              disabled={isImportingDraft}
            >
              <Upload size={16} />
              {isImportingDraft ? "Loading..." : "Load"}
            </AppleToolbarButton>
            <AppleToolbarButton onClick={requestResetDraft} tone="danger">
              <RefreshCcw size={16} />
              Reset
            </AppleToolbarButton>
          </div>
        </div>
      </header>
      {storageFailed && <p role="alert" className="p-3 text-red-700">Autosave gagal. Klik Save untuk menyimpan JSON.</p>}
      {draftFileError || exportError || localDraftError ? (
        <div
          className="mx-4 mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800"
          role="alert"
          aria-live="polite"
          data-draft-error
        >
          {draftFileError || exportError || localDraftError}
        </div>
      ) : null}

      <div data-review-ignore className="mx-4 mt-3 flex flex-wrap gap-4 text-sm font-semibold text-blue-900">
        <button type="button" onClick={() => { setShowIssues(true); jumpToValidationIssue(validationIssues); }}>
          {validationIssues.length ? validationIssues.length + " isian perlu dicek" : "Semua isian wajib lengkap"}
        </button>
        {!collaboration.active && <>
          <button type="button" onClick={() => setHistoryItems(historyItems ? null : savedDrafts())}>Riwayat</button>
          <button type="button" onClick={() => setDuplicateOpen(!duplicateOpen)}>Duplikat memo</button>
        </>}
      </div>
      {duplicateOpen && !collaboration.active && (
        <form data-review-ignore className="mx-4 mt-2 flex flex-wrap items-center gap-4 rounded-xl bg-white p-4 text-sm"
          onSubmit={event => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            const blank = createInitialMemoDraft();
            setDuplicateOpen(false);
            requestImport({
              ...draft, id: blank.id, reviewComments: [], reviewAuditLog: [],
              metadata: {...draft.metadata, noMemo: blank.metadata.noMemo, releaseDate: blank.metadata.releaseDate,
                projectName: draft.metadata.projectName + " (Salinan)", autoPerihal: true},
              ...(!fields.has("people") && {recipients: blank.recipients, ccRecipients: blank.ccRecipients,
                contacts: blank.contacts, signers: blank.signers, initials: blank.initials}),
              ...(!fields.has("schedule") && {pilotSchedule: blank.pilotSchedule, activities: blank.activities}),
              ...(!fields.has("appendix") && {appendixScenarios: blank.appendixScenarios}),
            });
          }}>
          <strong>Ikut salin</strong>
          <label><input name="people" type="checkbox" defaultChecked /> Penerima, PIC dan penanda tangan</label>
          <label><input name="schedule" type="checkbox" defaultChecked /> Jadwal dan aktivitas</label>
          <label><input name="appendix" type="checkbox" defaultChecked /> Skenario beserta tanggal dan PIC</label>
          <button type="submit" className="rounded-lg bg-blue-900 p-2 text-white">Buat salinan</button>
          <button type="button" onClick={() => setDuplicateOpen(false)}>Batal</button>
        </form>
      )}
      {historyItems && !collaboration.active && <section data-review-ignore className="mx-4 mt-2 rounded-xl bg-white p-4 text-sm">
        <h2 className="font-bold">Draft lokal dan 5 versi terakhir</h2>
        {!historyItems.length && <p>Belum ada versi tersimpan.</p>}
        {historyItems.map(item => <div className="flex items-center justify-between gap-2" key={item.key}><button type="button" className="block py-2 text-blue-900 hover:underline"
          onClick={() => {setHistoryItems(null); requestImport(item.draft);}}>
          {item.draft.metadata.projectName || "Tanpa nama"} · {new Date(item.savedAt).toLocaleString("id-ID")}
        </button>
          <button type="button" className="text-red-700" onClick={() => setRemoveItem(item)}>Hapus versi</button>
        </div>)}
      </section>}
      <ConfirmActionDialog open={!!removeItem} title="Hapus versi lokal?"
        description="Hanya cadangan yang dipilih akan dihapus. Isi editor tetap sama."
        confirmLabel="Hapus versi lokal" onCancel={() => setRemoveItem(null)}
        onConfirm={() => {
          if (removeItem) clearAutosavedDraft(removeItem.key, removeItem.savedAt);
          setHistoryItems(savedDrafts());
          setRemoveItem(null);
        }} />
      <div
        ref={splitContainerRef}
        className="grid w-full gap-4 px-3 py-4 xl:grid-cols-[minmax(0,var(--editor-pane))_12px_minmax(0,var(--preview-pane))] xl:gap-0 xl:px-4"
        style={{
          "--editor-pane": `${editorPanePercent}fr`,
          "--preview-pane": `${100 - editorPanePercent}fr`,
        } as React.CSSProperties}
      >
        <div data-editor-pane className="grid min-w-0 content-start gap-4 xl:pr-2">
          <Panel>
            <SectionTitle title="Kepada" />
            <div className="mt-6">
              <RecipientList
                recipients={draft.recipients}
                onChange={(recipients, options) =>
                  updateDraft(
                    (current) => ({ ...current, recipients }),
                    options?.recordHistory,
                  )
                }
              />
            </div>
          </Panel>

          <MetadataPanel
            key={draft.id}
            metadata={draft.metadata}
            updateMetadata={updateMetadata}
          />

          <CustomSectionSlot anchor="introduction" draft={draft} updateDraft={updateDraft} />

          <ReferencePanel draft={draft} updateDraft={updateDraft} />

          <CustomSectionSlot anchor="reference" draft={draft} updateDraft={updateDraft} />

          <DevelopmentPanel rows={draft.developmentRows} updateDraft={updateDraft} />

          <CustomSectionSlot anchor="development" draft={draft} updateDraft={updateDraft} />

          <Panel>
            <SectionTitle title={scheduleTitle(draft.metadata.memoType)} />
            <div className="mt-6">
              <FieldLabel label="Tanggal" fieldId="schedule" required>
                <DateRangePicker
                  startDate={draft.pilotSchedule.startDate}
                  endDate={draft.pilotSchedule.endDate}
                  dates={draft.pilotSchedule.dates}
                  onChange={(pilotSchedule) =>
                    updateDraft((current) => ({ ...current, pilotSchedule }), true)
                  }
                />
              </FieldLabel>
            </div>
          </Panel>

          <CustomSectionSlot anchor="pilot-schedule" draft={draft} updateDraft={updateDraft} />

          <ActivitiesPanel rows={draft.activities} updateDraft={updateDraft} />

          <CustomSectionSlot anchor="activities" draft={draft} updateDraft={updateDraft} />

          <Panel>
            <SectionTitle title="Akses Link" />
            <div className="mt-6 grid gap-3">
              <fieldset className="grid gap-2">
                <legend className="text-xs font-medium text-slate-600">Memo memerlukan Akses Link?</legend>
                <div className="flex gap-2">
                  {[
                    ["Tidak", false],
                    ["Ya", true],
                  ].map(([label, value]) => (
                    <label
                      key={String(label)}
                      className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-400 bg-white px-3 text-sm font-medium text-slate-700"
                    >
                      <input
                        type="radio"
                        checked={draft.metadata.accessLinkEnabled === value}
                        onChange={() => updateMetadata({ accessLinkEnabled: Boolean(value) })}
                        className="h-4 w-4 border-slate-400 text-slate-900 focus:ring-slate-900"
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <FieldLabel label="URL Akses" fieldId="accessLink" required={draft.metadata.accessLinkEnabled}>
                <input
                  value={draft.metadata.accessLink}
                  disabled={!draft.metadata.accessLinkEnabled}
                  onChange={(event) => updateMetadata({ accessLink: event.target.value })}
                  className="h-10 rounded-md border border-slate-400 px-3 text-[15px] font-medium outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 disabled:bg-slate-100 disabled:text-slate-400"
                />
              </FieldLabel>
            </div>
          </Panel>

          <CustomSectionSlot anchor="access-link" draft={draft} updateDraft={updateDraft} />

          <AttachmentsPanel
            enabled={draft.attachmentsEnabled}
            attachments={draft.attachments}
            updateDraft={updateDraft}
          />

          <CustomSectionSlot anchor="attachments" draft={draft} updateDraft={updateDraft} />

          <ContactsPanel draft={draft} updateDraft={updateDraft} />

          <Panel>
            <SectionTitle title="Signature" />
            <div className="mt-6 grid gap-3">
              {draft.signers.map((signer) => (
                <div key={signer.id} className="grid gap-3 rounded-md border border-slate-200 p-3 md:grid-cols-[1fr_1fr_40px]">
                  <FieldLabel label="Nama" fieldId={`signer-name-${signer.id}`} required>
                    <input
                      value={signer.name}
                      onChange={(event) =>
                        updateDraft((current) => ({
                          ...current,
                          signers: current.signers.map((item) =>
                            item.id === signer.id ? { ...item, name: event.target.value } : item,
                          ),
                        }))
                      }
                      className="h-10 rounded-md border border-slate-400 px-3 text-[15px] font-medium outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
                    />
                  </FieldLabel>
                  <FieldLabel label="Jabatan" fieldId={`signer-title-${signer.id}`} required>
                    <input
                      value={signer.title}
                      onChange={(event) =>
                        updateDraft((current) => ({
                          ...current,
                          signers: current.signers.map((item) =>
                            item.id === signer.id ? { ...item, title: event.target.value } : item,
                          ),
                        }))
                      }
                      className="h-10 rounded-md border border-slate-400 px-3 text-[15px] font-medium outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
                    />
                  </FieldLabel>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((current) => ({
                        ...current,
                        signers: current.signers.filter((item) => item.id !== signer.id),
                      }), true)
                    }
                    className="mt-5 flex h-10 w-10 items-center justify-center rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50"
                    aria-label="Hapus signer"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-3 flex justify-end">
              <IconButton
                onClick={() =>
                  updateDraft((current) => ({
                    ...current,
                    signers: [...current.signers, createSignerRow()],
                  }), true)
                }
              >
                <Plus size={16} />
                Signer
              </IconButton>
            </div>
          </Panel>

          <Panel>
            <SectionTitle title="Tembusan" />
            <div className="mt-6">
              <RecipientList
                recipients={draft.ccRecipients}
                required
                genderRequired={false}
                genderPlaceholder="Sapaan"
                defaultGender=""
                onChange={(ccRecipients, options) =>
                  updateDraft(
                    (current) => ({ ...current, ccRecipients }),
                    options?.recordHistory,
                  )
                }
              />
            </div>
          </Panel>

          <Panel>
            <SectionTitle title="Inisial" />
            <div className="mt-6 grid items-end gap-3 md:grid-cols-[1fr_140px]">
              <FieldLabel label="Inisial" fieldId="initials" required>
                <input
                  value={draft.initials}
                  onChange={(event) =>
                    updateDraft((current) => ({ ...current, initials: event.target.value }))
                  }
                  className="h-10 w-full rounded-md border border-slate-400 px-3 text-[15px] font-medium outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
                />
              </FieldLabel>
              <FieldLabel label="UAT" fieldId="initialsBureau" required>
                <select
                  value={draft.initialsBureau}
                  onChange={(event) =>
                    updateDraft((current) => ({
                      ...current,
                      initialsBureau: event.target.value as Bureau,
                    }))
                  }
                  className="h-10 rounded-md border border-slate-400 bg-white px-3 text-[15px] font-medium text-slate-950 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
                >
                  {bureaus.map((bureau) => (
                    <option key={bureau} value={bureau}>UAT {bureau}</option>
                  ))}
                </select>
              </FieldLabel>
            </div>
          </Panel>

          <AppendixPanel
            rows={draft.appendixScenarios}
            updateDraft={updateDraft}
            validationIssues={showIssues ? validationIssues : noIssues}
            letterResetPerDate={draft.scenarioLetterResetPerDate}
            onLetterResetPerDateChange={changeLetterReset}
          />
        </div>

        <button
          type="button"
          role="separator"
          aria-label="Geser pembagi input dan preview"
          aria-orientation="vertical"
          aria-valuemin={25}
          aria-valuemax={70}
          aria-valuenow={Math.round(editorPanePercent)}
          onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
          onPointerMove={(event) => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
            const bounds = splitContainerRef.current?.getBoundingClientRect();
            if (!bounds) return;
            setEditorPanePercent(Math.min(70, Math.max(25, ((event.clientX - bounds.left) / bounds.width) * 100)));
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            setEditorPanePercent((value) => Math.min(70, Math.max(25, value + (event.key === "ArrowRight" ? 2 : -2))));
          }}
          className="group hidden cursor-col-resize touch-none items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b4d78]/30 xl:flex"
        >
          <span className="h-14 w-1 rounded-full bg-[#b9c9dc] transition group-hover:bg-[#1b4d78]" />
        </button>

        <aside
          data-preview-pane
          className="sticky top-[112px] max-h-[calc(100dvh-128px)] min-w-0 self-start overflow-hidden rounded-[22px] border border-[#c9d3df] bg-[#f7f9fc] shadow-[0_18px_40px_rgba(31,45,61,0.08)] xl:ml-2"
        >
          <div ref={previewRef} className="max-h-[calc(100dvh-128px)] overflow-auto">
            <div className="flex items-center justify-between border-b border-[#c9d3df] bg-white px-5 py-3">
              <div>
                <h2 className="text-sm font-bold text-[#0f2d4a]">Preview</h2>
                <button type="button" className="text-xs text-blue-900 underline" aria-pressed={fitPreview}
                  onClick={() => setFitPreview(value => !value)}>{fitPreview ? "Ukuran asli" : "Sesuaikan lebar"}</button>
              </div>
              <span className="inline-flex items-center gap-2 rounded-[12px] bg-[#d9e8f5] px-2.5 py-1 text-xs font-medium text-[#0f2d4a] ring-1 ring-[#c9d3df]">
                <FileText size={14} />
                {pages.length} pages
              </span>
            </div>
            <div className="min-w-[1144px]" style={{zoom: fitPreview ? "var(--sheet-scale, 1)" : 1}}>
              <MemoPreview pages={pages} draft={draft} onNavigateField={navigatePreviewField} />
            </div>
          </div>
        </aside>
      </div>
      <footer className="mx-auto mt-4 w-full px-4 pb-8 pt-4 text-center text-[13px] font-extrabold tracking-[0.02em] text-[#5b6778] before:mx-auto before:mb-3.5 before:block before:h-px before:w-[min(420px,72%)] before:bg-gradient-to-r before:from-transparent before:via-[#c9d3df] before:to-transparent before:content-['']">
        Developed by Alex Surya Marcelo (UAT - A) &bull; Memo Generator
      </footer>
      <ReviewCommentsPopup
        open={reviewOpen}
        comments={draft.reviewComments ?? []}
        auditLog={draft.reviewAuditLog ?? []}
        commentMode={commentMode}
        onToggleOpen={() => setReviewOpen((current) => !current)}
        onToggleCommentMode={requestToggleCommentMode}
        onFocus={(comment) => focusReviewTarget(comment, appRootRef.current)}
        onReply={openReplyComment}
        onEdit={openEditComment}
        onToggleResolve={toggleResolveComment}
        onDelete={deleteReviewComment}
      />
      <ReviewCommentDialog
        state={commentDialog}
        actor={collaboratorName}
        text={commentText}
        onTextChange={setCommentText}
        onCancel={() => setCommentDialog(null)}
        onSave={saveReviewComment}
      />
      <CollaboratorIdentityDialog
        state={identityDialog}
        name={identityInput}
        onNameChange={setIdentityInput}
        onCancel={cancelIdentityDialog}
        onContinue={continueIdentityDialog}
      />
      <DraftCommentsDecisionDialog
        open={Boolean(pendingDraftImport)}
        onRemoveComments={removeCommentsFromPendingDraft}
        onKeepComments={() => {
          if (pendingDraftImport) completeDraftImport(pendingDraftImport);
        }}
      />
      <DraftRecoveryDialog
        candidate={recoveryCandidate}
        onRestore={restoreRecoveredDraft}
        onDiscard={discardRecoveredDraft}
      />
      <ConfirmActionDialog open={!!replacement} title="Ganti draft aktif?"
        description={collaboration.active ? "Isi room akan berubah untuk semua peserta." : "Draft aktif akan dicadangkan ke Riwayat sebelum diganti."}
        confirmLabel="Ganti draft" onConfirm={() => replacement && acceptImport(replacement)}
        onCancel={() => setReplacement(null)} />
      <ConfirmActionDialog
        open={resetDialogOpen}
        title="Reset draft?"
        description={
          collaboration.active
            ? "Reset akan menghapus data shared room untuk semua user. Tindakan ini tidak bisa dibatalkan."
            : "Semua isian di draft ini akan dihapus. Tindakan ini tidak bisa dibatalkan."
        }
        confirmLabel="Reset draft"
        icon={<RefreshCcw size={19} />}
        onConfirm={performResetDraft}
        onCancel={() => setResetDialogOpen(false)}
        testId="reset-draft"
      />
      <div
        className="fixed bottom-[18px] right-[18px] z-40 flex flex-col gap-2 rounded-[10px] border border-[#c9d3df]/90 bg-white/95 p-2 shadow-[0_16px_34px_rgba(23,32,42,0.16)] backdrop-blur max-[760px]:bottom-3 max-[760px]:right-3 max-[760px]:flex-row"
        data-review-ignore
      >
        <button
          type="button"
          onClick={exportDocx}
          disabled={isExporting}
          aria-label="Buat dokumen Word cepat"
          className="inline-flex min-h-10 min-w-32 items-center justify-center gap-2 rounded-md border border-[#1b4d78] bg-[#1b4d78] px-3 text-[13px] font-extrabold leading-none text-white shadow-[0_10px_22px_rgba(27,77,120,0.18)] transition hover:bg-[#163754] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20 disabled:cursor-not-allowed disabled:opacity-45 max-[760px]:min-w-0"
          data-floating-generate
        >
          <Download size={16} />
          Generate Docx
          <span className="rounded-full bg-white/20 px-2 py-1 text-[11px] font-black leading-none text-white">
            {pages.length} pages
          </span>
        </button>
        <button
          type="button"
          onClick={() => setReviewOpen((current) => !current)}
          className="inline-flex min-h-10 min-w-32 items-center justify-center gap-2 rounded-md border border-[#1b4d78] bg-[#1b4d78] px-3 text-[13px] font-extrabold leading-none text-white shadow-[0_10px_22px_rgba(27,77,120,0.18)] transition hover:bg-[#163754] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20 max-[760px]:min-w-0"
          aria-expanded={reviewOpen}
          aria-controls="review-comments-popup"
          aria-label="Komentar Review"
          title="Komentar review"
        >
          <MessageSquare size={16} />
          Comment
          {unresolvedReviewCount ? (
            <span className="rounded-full bg-[#fff200] px-2 py-1 text-[11px] font-black leading-none text-[#5c4300]">{unresolvedReviewCount}</span>
          ) : null}
        </button>
      </div>
    </main>
  );
}
