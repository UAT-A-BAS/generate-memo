# Prompt: tab-close guard + autosave/restore + reset confirmation

Gunakan prompt ini di project React/Next lain (sesuaikan nama file, nama field, dan label bahasa project tersebut). Jangan mengubah perilaku lain di luar yang diminta.

## Tujuan

Saat user menutup tab / refresh / pindah halaman:

- Kalau draft masih kosong: tidak ada dialog, keluar langsung.
- Kalau minimal 1 field sudah berubah dari draft kosong DAN kolaborasi realtime belum aktif: browser menampilkan konfirmasi "mau keluar?".
- Kalau kolaborasi aktif: tidak ada konfirmasi, karena draft sudah tersimpan di server.
- Kalau user pernah start collab lalu leave dan mengedit lokal lagi: konfirmasi aktif lagi.

Selain itu:

- Draft di-autosave ke `localStorage` supaya konfirmasi bukan satu-satunya proteksi.
- Saat halaman dibuka lagi, tampilkan dialog "Draft tersimpan ditemukan" dengan pilihan "Pulihkan draft" / "Mulai baru".
- Tombol Reset memakai dialog konfirmasi custom, bukan `window.confirm`.

## Batasan browser (jangan dilawan)

- `beforeunload` hanya boleh memicu dialog bawaan browser. Teks dan tombol tidak bisa dikustom. Cukup `event.preventDefault()` dan `event.returnValue = ""`.
- Tidak bisa membedakan close tab vs refresh vs navigasi keluar. Semua kena.
- iOS Safari dan WebView tertentu (mis. Power Apps mobile) bisa melewati `beforeunload`. Karena itu autosave + flush `pagehide`/`visibilitychange` wajib ada.

## 1. Deteksi "draft punya isi"

Buat util murni, misalnya `src/utils/draftContent.ts`.

Aturan:

- Bandingkan draft sekarang dengan draft kosong dari factory yang sudah ada (mis. `createInitialMemoDraft()`).
- Normalisasi rekursif: buang semua generated id (`id`, `dateGroupId`, `sectionGroupId`, `targetId`, `headingPath[].id`, dst.), `updatedAt`, dan `reviewAuditLog` (atau padanan timestamp/audit di project ini). Cek juga key yang berakhiran `Id`/`Ids`, karena id row sering tidak bernama `id`. Kalau lupa, draft kosong akan selalu terlihat "ada isi". Sort key object supaya perbandingan stabil.
- Jangan pakai counter edit / flag `touched`. Draft yang diisi lalu dikosongkan lagi harus kembali dianggap kosong.
- Perubahan apa pun yang tersisa dihitung isi, termasuk ganti dropdown/toggle (bukan cuma teks).
- Cache signature draft kosong di module scope.

```ts
import type { MemoDraft } from "@/types/memo";
import { createInitialMemoDraft } from "@/templates/bcaMemoTemplate";

const VOLATILE_DRAFT_KEYS = new Set(["id", "updatedAt", "reviewAuditLog"]);

function isVolatileKey(key: string) {
  return VOLATILE_DRAFT_KEYS.has(key) || key.endsWith("Id") || key.endsWith("Ids");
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

export function hasMeaningfulDraftContent(draft: MemoDraft) {
  return signatureOf(draft) !== blankSignature();
}
```

## 2. Storage autosave

Buat `src/utils/draftAutosave.ts`: key versi, `readAutosavedDraft`, `writeAutosavedDraft`, `clearAutosavedDraft`.

Aturan:

- Bentuk payload `{ savedAt: ISOString, draft }`.
- `writeAutosavedDraft` menulis HANYA kalau `hasMeaningfulDraftContent(draft)`; kalau kosong, `removeItem`. Jadi draft kosong tidak pernah memunculkan dialog recovery.
- Saat read, normalisasi draft lewat normalizer project, abaikan payload korup, dan jangan return kalau ternyata tidak ada isi.
- Semua akses `localStorage` dibungkus `try/catch` (private mode / quota / blocked storage tidak boleh mengganggu editing).
- Saat collab aktif, autosave tidak perlu jalan; hapus key yang ada sekali saat collab mulai.

```ts
import type { MemoDraft } from "@/types/memo";
import { normalizeMemoDraft } from "@/templates/bcaMemoTemplate";
import { hasMeaningfulDraftContent } from "./draftContent";

export const DRAFT_AUTOSAVE_KEY = "memo-builder-fresh:autosave-v1";

export type AutosavedDraft = { savedAt: string; draft: MemoDraft };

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
    return { savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : "", draft };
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
    window.localStorage.setItem(
      DRAFT_AUTOSAVE_KEY,
      JSON.stringify({ savedAt: new Date().toISOString(), draft }),
    );
  } catch {}
}

export function clearAutosavedDraft() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(DRAFT_AUTOSAVE_KEY);
  } catch {}
}
```

## 3. Hook tab-close guard

Buat `src/features/.../useLeaveGuard.ts`.

- Listener hanya terpasang kalau `enabled`.
- `shouldWarn` dievaluasi saat event terjadi, bukan saat render, supaya keystroke terakhir tetap dihitung.
- Sebelum `preventDefault`, panggil `onBeforeWarn()` untuk flush autosave sinkron (localStorage sinkron).
- Jangan pakai ref yang dimutasi saat render (React Compiler lint akan menolak). Cukup masukkan callback ke dependency effect.

```ts
"use client";

import { useEffect } from "react";

export function useLeaveGuard({
  enabled,
  shouldWarn,
  onBeforeWarn,
}: {
  enabled: boolean;
  shouldWarn: () => boolean;
  onBeforeWarn?: () => void;
}) {
  useEffect(() => {
    if (!enabled) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!shouldWarn()) return;
      onBeforeWarn?.();
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [enabled, onBeforeWarn, shouldWarn]);
}
```

## 4. Hook autosave

Buat `src/features/.../useDraftAutosave.ts`.

- Debounce ±600 ms setiap draft berubah.
- Flush juga di `pagehide` dan saat `document.hidden` (backup untuk mobile/WebView yang melewati `beforeunload`).
- Bersihkan timer dan listener di cleanup.
- Jangan pakai ref yang dimutasi saat render; tutup langsung variabel `draft` di effect dengan dependency `[draft, enabled]`.

```ts
"use client";

import { useEffect } from "react";
import type { MemoDraft } from "@/types/memo";
import { writeAutosavedDraft } from "@/utils/draftAutosave";

const AUTOSAVE_DEBOUNCE_MS = 600;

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
```

## 5. Dialog

Buat dua komponen dialog di folder feature:

1. `DraftRecoveryDialog`
   - Props: `candidate: AutosavedDraft | null`, `onRestore`, `onDiscard`.
   - Judul: "Draft tersimpan ditemukan".
   - Deskripsi menyebut waktu autosave (`Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" })`, fallback tanpa waktu kalau invalid).
   - Tombol: "Mulai baru" (secondary), "Pulihkan draft" (primary).
   - `role="dialog"`, `aria-modal`, `aria-labelledby`, `aria-describedby`, autofocus ke "Pulihkan draft".
   - Atribut stabil untuk test, mis. `data-draft-recovery-dialog`.

2. `ConfirmActionDialog`
   - Props: `open`, `title`, `description`, `confirmLabel`, `cancelLabel = "Batal"`, `icon`, `onConfirm`, `onCancel`.
   - `role="dialog"`, autofocus ke tombol Batal (aksi destruktif jangan jadi default Enter), tutup dengan Escape.
   - Dipakai untuk Reset.

Jangan pakai `window.confirm`, `window.alert`, atau `window.prompt` di flow ini.

## 6. Wiring di komponen utama

Urutan dan aturan:

1. State:
   - `hasDraftContent` (debounce ±250 ms untuk UI, bukan untuk keputusan unload).
   - `recoveryCandidate`, `recoveryChecked`.
   - `resetDialogOpen`.
2. Baca autosave sekali saat mount, di dalam `setTimeout(..., 0)` supaya markup hydration sama dan tidak set state sinkron di effect:
   - Skip kalau URL punya parameter room/invite (join flow jangan ditabrak dialog recovery).
   - Kalau ada kandidat → `setRecoveryCandidate`.
   - Selalu `setRecoveryChecked(true)`.
3. `useLeaveGuard({ enabled: hasLoaded && !collaboration.active && !recoveryCandidate, shouldWarn: () => hasMeaningfulDraftContent(draft), onBeforeWarn: () => writeAutosavedDraft(draft) })`.
4. `useDraftAutosave(draft, { enabled: hasLoaded && recoveryChecked && !recoveryCandidate && !collaboration.active })`.
   - `recoveryCandidate` wajib masuk gate, kalau tidak draft kosong akan menimpa kandidat sebelum user memilih.
5. Debounce content untuk pill: `setTimeout` ±250 ms, dihitung ulang dari draft terbaru.
6. `document.title`: "• Memo Generator" saat ada isi & collab nonaktif, selain itu "Memo Generator". Kembalikan title normal saat unmount.
7. Saat `collaboration.active` berubah false → true, panggil `clearAutosavedDraft()` sekali (pakai ref penanda transisi).
8. Handler:
   - `requestReset`: kalau collab aktif ATAU ada isi → buka dialog; selain itu reset langsung.
   - `performReset`: `resetDraft()`, `clearAutosavedDraft()`, tutup dialog, bersihkan error/validation.
   - `restoreRecoveredDraft`: `replaceDraft(candidate.draft, "loaded")`, kosongkan kandidat, bersihkan error.
   - `discardRecoveredDraft`: `clearAutosavedDraft()`, kosongkan kandidat.
9. UI:
   - Pill di header: "Belum dibagikan" (tone amber) hanya saat `hasDraftContent && !collaboration.active`; `title`/tooltip jelaskan bahwa menutup tab akan meminta konfirmasi.
   - Render `<DraftRecoveryDialog />` dan `<ConfirmActionDialog />` bersama dialog lain.
   - Deskripsi reset berbeda saat collab aktif: "Reset akan menghapus data shared room untuk semua user. Tindakan ini tidak bisa dibatalkan."

## 7. Test yang wajib ada

Playwright (atau e2e yang dipakai project):

1. Draft kosong: dispatch `new Event("beforeunload", { cancelable: true })` → `defaultPrevented === false`; pill tidak tampil; storage null.
2. Satu field diisi: `defaultPrevented === true`; pill tampil; storage terisi.
3. Isi lalu kosongkan lagi: `defaultPrevented === false`.
4. Reload: dialog recovery muncul; klik "Pulihkan draft" → nilai field kembali.
5. Reload: klik "Mulai baru" → draft kosong dan key storage terhapus.
6. Reset saat kosong: tidak ada dialog. Reset saat ada isi: dialog muncul, "Batal" mempertahankan isi, konfirmasi mengosongkan dan menghapus storage.
7. Collab aktif: warning mati (`defaultPrevented === false`), pill hilang.

Catatan test:

- Dispatch event `beforeunload` sintetis untuk menguji guard; dialog browser asli tidak bisa di-assert.
- Untuk memastikan autosave selesai sebelum reload, tunggu sampai storage berisi (poll), bukan `sleep` tetap.
- Test lama yang mengandalkan "draft reset saat reload" harus diubah menjadi alur recovery.

## 8. Acceptance criteria

- Tutup tab dengan draft kosong tidak menampilkan apa-apa.
- Tutup tab dengan minimal satu perubahan draft dan collab tidak aktif menampilkan konfirmasi browser.
- Setelah start collab, tutup tab tidak menampilkan konfirmasi; setelah leave collab dan edit lagi, konfirmasi kembali aktif.
- Refresh dengan draft berisi selalu menawarkan pulihkan/mulai baru, tanpa race dengan join room.
- Autosave tetap jalan walau `beforeunload` tidak dipanggil (pagehide/visibilitychange).
- `window.confirm` tidak dipakai lagi untuk Reset.
- `npx tsc --noEmit` dan lint lulus.

## 9. Batasan project ini (sesuaikan, jangan disalin mentah)

- Nama factory draft kosong, normalizer, dan state store berbeda per project.
- Kalau draft disimpan di server saat collab, pastikan definisi "collab aktif" memakai state koneksi yang benar.
- Kalau project punya beberapa jenis draft (mis. template berbeda), baseline harus dibuat dari template yang sedang aktif, bukan satu template hard-coded.
- Jangan mengubah teks dialog bawaan browser; tidak ada API untuk itu.
