import { readFile } from "node:fs/promises";
import { expect, test, type Download, type Page } from "@playwright/test";
import JSZip from "jszip";
import {
  ACTIVITY_NUMBERED_COLUMN_WIDTHS,
  BODY_COLUMN_GAP,
  BODY_COLUMN_INDENT,
  BODY_TITLE_WIDTH,
  bodyTableBaseColumnWidths,
  developmentColumnWidthsTwips,
  DEVELOPMENT_COLUMN_WIDTHS,
  DEVELOPMENT_SINGLE_COLUMN_WIDTHS,
  fittedDevelopmentColumnWidths,
  MAIN_BODY_CONTENT_WIDTH,
  MAIN_BODY_TABLE_WIDTH,
  MAIN_PAGE_CONTENT_WIDTH,
} from "../src/documentLayout";
import { validateMemoDraftPayload } from "../workers/collab/draftValidation.mjs";

function richText(text: string) {
  return {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: text ? [{ type: "text", text }] : [],
      },
    ],
  };
}

function richTextWithHardBreaks(lines: string[]) {
  return {
    type: "doc",
    content: [{
      type: "paragraph",
      content: lines.flatMap((text, index) => [
        ...(index ? [{ type: "hardBreak" }] : []),
        { type: "text", text },
      ]),
    }],
  };
}

function richList(type: "bulletList" | "orderedList", items: string[]) {
  return {
    type: "doc",
    content: [
      {
        type,
        attrs: type === "orderedList" ? { start: 1 } : undefined,
        content: items.map((text) => ({
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text }],
            },
          ],
        })),
      },
    ],
  };
}

function richListFrom(type: "bulletList" | "orderedList", start: number, items: string[]) {
  const doc = richList(type, items);
  if (type === "orderedList") {
    doc.content[0].attrs = { start };
  }
  return doc;
}

async function numberingXmlFrom(download: Download) {
  const path = await download.path();
  if (!path) throw new Error("DOCX download has no path");
  const zip = await JSZip.loadAsync(await readFile(path));
  return zip.file("word/numbering.xml")!.async("string");
}

function docxParagraphWith(xml: string, text: string) {
  return [...xml.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)]
    .find((match) => match[0].includes(text))?.[0] ?? "";
}

function numberingLevelFor(xml: string, numbering: string, text: string) {
  const paragraph = docxParagraphWith(xml, text);
  const numId = paragraph.match(/<w:numId w:val="(\d+)"\/>/)?.[1];
  const level = paragraph.match(/<w:ilvl w:val="(\d+)"\/>/)?.[1];
  const concrete = [...numbering.matchAll(/<w:num\b[\s\S]*?<\/w:num>/g)]
    .find((match) => match[0].startsWith(`<w:num w:numId="${numId}"`))?.[0] ?? "";
  const abstractId = concrete.match(/<w:abstractNumId w:val="(\d+)"\/>/)?.[1];
  const abstract = [...numbering.matchAll(/<w:abstractNum\b[\s\S]*?<\/w:abstractNum>/g)]
    .find((match) => match[0].startsWith(`<w:abstractNum w:abstractNumId="${abstractId}"`))?.[0] ?? "";
  return [...abstract.matchAll(/<w:lvl\b[\s\S]*?<\/w:lvl>/g)]
    .find((match) => match[0].startsWith(`<w:lvl w:ilvl="${level}"`))?.[0] ?? "";
}

function richListWithTrailingEmpty(type: "bulletList" | "orderedList", items: string[]) {
  const doc = richList(type, items);
  return {
    ...doc,
    content: [
      ...doc.content,
      { type: "paragraph", content: [] },
    ],
  };
}

function richTextWithList(
  text: string,
  type: "bulletList" | "orderedList",
  items: string[],
) {
  return {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text }],
      },
      richList(type, items).content[0],
      { type: "paragraph", content: [] },
    ],
  };
}

function completeDraft() {
  return {
    metadata: {
      memoType: "Pilot",
      projectName: "BDS Web Gen 2 versi 4.3.0",
      bureau: "A",
      autoPerihal: true,
      accessLinkEnabled: true,
      accessLink: "https://bdswebg2-pilot.intra.bca.co.id:63144/#/auth/login",
    },
    recipients: [{ id: "recipient-test", gender: "Ibu", name: "Agustina", position: "Kepala Operasi Cabang Pluit" }],
    developmentRows: [{ id: "development-test", item: richText("Pengembangan"), description: richText("Keterangan") }],
    pilotSchedule: { startDate: "2026-05-07", endDate: "2026-05-21" },
    activities: [{ id: "activity-test", startDate: "2026-05-07", endDate: "2026-05-21", owner: "Tim APV", activity: richText("Aktivitas") }],
    attachmentsEnabled: true,
    attachments: [
      "Draft SE Perihal: Pengembangan Pembukaan Rekening Giro Badan",
      "Skenario Pilot Implementasi BDS Web Gen 2 versi 4.3.0",
    ].join("\n"),
    contacts: [{ id: "contact-test", name: "Nama PIC", email: "pic@example.com" }],
    signers: [{ id: "signer-test", name: "Signer", title: "Jabatan" }],
    ccRecipients: [{ id: "cc-test", gender: "Bapak", name: "Verry Iskandar", position: "Kepala KCU Pluit" }],
    initials: "abc",
    initialsBureau: "A",
    appendixScenarios: [{
      id: "scenario-test",
      dateGroupId: "scenario-date-test",
      startDate: "2026-05-07",
      endDate: "2026-05-21",
      section: "Verifikasi Landing Page Pemol Giro Badan (SEEDS)",
      scenario: richText("Verifikasi pencarian data"),
      expectedResult: richText("Berhasil melakukan filter data"),
      pic: "Tim APV",
      notes: richText(""),
    }],
  };
}

function draftWithReviewComments() {
  const createdAt = "2026-07-24T08:00:00.000Z";
  return {
    ...completeDraft(),
    reviewComments: [
      {
        id: "review-import-project",
        type: "field",
        targetId: "projectName",
        targetLabel: "Nama Project",
        path: [],
        text: "Komentar project dari draft",
        author: "Reviewer Import",
        resolved: false,
        createdAt,
        updatedAt: createdAt,
        replies: [],
      },
      {
        id: "review-import-contact",
        type: "field",
        targetId: "contact-name-contact-test",
        targetLabel: "PIC",
        path: [],
        text: "Komentar PIC dari draft",
        author: "Reviewer Import",
        resolved: false,
        createdAt,
        updatedAt: createdAt,
        replies: [],
      },
    ],
    reviewAuditLog: [
      {
        id: "audit-comment-import",
        action: "comment-created",
        actor: "Reviewer Import",
        description: "menambahkan komentar pada Nama Project",
        commentId: "review-import-project",
        targetLabel: "Nama Project",
        createdAt,
      },
      {
        id: "audit-comment-import-contact",
        action: "comment-created",
        actor: "Reviewer Import",
        description: "menambahkan komentar pada PIC",
        commentId: "review-import-contact",
        targetLabel: "PIC",
        createdAt,
      },
      {
        id: "audit-collab-import",
        action: "collaboration-started",
        actor: "Reviewer Import",
        description: "memulai kolaborasi",
        createdAt,
      },
    ],
  };
}

function denseAppendixDraft() {
  return {
    ...completeDraft(),
    appendixScenarios: Array.from({ length: 12 }, (_, index) => {
      const dateIndex = Math.floor(index / 4);
      const day = 7 + dateIndex;
      return {
        id: `scenario-${index}`,
        dateGroupId: `date-${dateIndex}`,
        sectionGroupId: `section-${dateIndex}`,
        startDate: `2026-05-${String(day).padStart(2, "0")}`,
        endDate: `2026-05-${String(day).padStart(2, "0")}`,
        section: `Bagian ${dateIndex + 1}`,
        scenario: richText(`Skenario ${index + 1}`),
        expectedResult: richText(`Hasil ${index + 1}`),
        pic: "Tim APV",
        notes: richText(""),
      };
    }),
  };
}

function momScenarioPayload() {
  return {
    version: "mom-generator-draft-v1",
    projectName: "MUST NOT REPLACE MEMO",
    recipients: [{ position: "MUST NOT REPLACE RECIPIENTS" }],
    lampiranState: [
      {
        date: "01-07-2026",
        features: [
          {
            title: "Fitur Alpha",
            scenarios: [
              { activity: "Langkah Alpha 1", result: "Hasil Alpha 1" },
              { activity: "Langkah Alpha 2", result: "Hasil Alpha 2" },
            ],
          },
        ],
      },
      {
        date: "08-07-2026 - 09-07-2026",
        features: [
          {
            title: "Fitur Beta",
            scenarios: [{ activity: "Langkah Beta", result: "Hasil Beta" }],
          },
        ],
      },
    ],
  };
}

async function xlsxScenarioWorkbook() {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`);
  zip.file("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <bookViews><workbookView activeTab="1"/></bookViews>
  <sheets>
    <sheet name="Arsip" sheetId="1" state="hidden" r:id="rId1"/>
    <sheet name="Skenario Aktif" sheetId="2" r:id="rId2"/>
    <sheet name="Skenario Lain" sheetId="3" r:id="rId3"/>
  </sheets>
</workbook>`);
  zip.file("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>
</Relationships>`);

  const escapeXml = (value: string) =>
    value
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const cell = (reference: string, value: string) =>
    `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
  const row = (number: number, values: string[]) =>
    `<row r="${number}">${values.map((value, index) => value ? cell(`${String.fromCharCode(65 + index)}${number}`, value) : "").join("")}</row>`;
  const sheet = (rows: string, merges = "") => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rows}</sheetData>${merges}
</worksheet>`;

  zip.file("xl/worksheets/sheet1.xml", sheet(row(1, ["Arsip", "", "", "", ""])));
  zip.file("xl/worksheets/sheet2.xml", sheet([
    row(1, ["Lampiran - Skenario Pilot Implementasi", "", "", "", ""]),
    row(2, ["No", "Aktivitas", "Hasil/Expected", "PIC", "Tanggal"]),
    row(3, ["A. Verifikasi Utama", "", "", "", ""]),
    row(4, ["1", "Skenario langsung\nBaris lanjutan shift enter", "Hasil langsung\nBaris kedua hasil", "PIC Utama", "9 Juli 2026"]),
    row(5, ["A.1. Verifikasi Input", "", "", "", ""]),
    row(6, ["1", "Melakukan Txn 9623\n• Input nomor CIN Organisasi\n• Tekan F12", "Hasil subbagian\n1. Validasi pertama\n2. Validasi kedua", "PIC Input", ""]),
    row(7, ["A.1.1. Kondisi Khusus", "", "", "", ""]),
    row(8, ["1", "Skenario sub-subbagian", "Hasil khusus", "PIC Khusus", ""]),
    row(9, ["No", "Aktivitas", "Hasil/Expected", "PIC", "Tanggal"]),
    row(10, ["B. Verifikasi Kedua", "", "", "", ""]),
    row(11, ["1", "Skenario kedua", "Hasil kedua", "PIC Kedua", "10 Juli 2026"]),
  ].join("")));
  zip.file("xl/worksheets/sheet3.xml", sheet([
    row(1, ["No", "Aktivitas", "Hasil", "PIC"]),
    row(2, ["9 -12 Juni 2026", "", "", ""]),
    row(3, ["A. Verifikasi Sheet Lain", "", "", ""]),
    row(4, ["1", "Skenario sheet lain", "Hasil lain", "PIC Lain"]),
  ].join(""), '<mergeCells count="1"><mergeCell ref="A2:D2"/></mergeCells>'));

  return zip.generateAsync({ type: "nodebuffer" });
}

async function xlsxBreakAndSectionWorkbook() {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`);
  zip.file("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <bookViews><workbookView activeTab="0"/></bookViews>
  <sheets><sheet name="Skenario" sheetId="1" r:id="rId1"/></sheets>
</workbook>`);
  zip.file("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`);
  // Shared strings use a <br/> run for Alt+Enter (like the legacy MOM template)
  zip.file("xl/sharedStrings.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="8" uniqueCount="8">
  <si><t>No</t></si>
  <si><t>Aktivitas</t></si>
  <si><t>Hasil/Expected</t></si>
  <si><t>PIC</t></si>
  <si><r><t>D. Verifikasi A</t></r></si>
  <si><t>1</t></si>
  <si><r><t>Langkah satu alias</t></r><r><br/></r><r><t>Langkah dua</t></r></si>
  <si><t>Pic Contoh</t></si>
</sst>`);
  const cell = (ref: string, si: string) =>
    `<c r="${ref}" t="s"><v>${si}</v></c>`;
  zip.file("xl/worksheets/sheet1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">${cell("A1", "0")}${cell("B1", "1")}${cell("C1", "2")}${cell("D1", "3")}</row>
    <row r="2">${cell("A2", "4")}</row>
    <row r="3">${cell("A3", "5")}${cell("B3", "6")}${cell("C3", "6")}${cell("D3", "7")}</row>
  </sheetData>
</worksheet>`);

  return zip.generateAsync({ type: "nodebuffer" });
}

async function xlsxUndatedWorkbook() {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`);
  zip.file("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <bookViews><workbookView activeTab="0"/></bookViews>
  <sheets><sheet name="Skenario" sheetId="1" r:id="rId1"/></sheets>
</workbook>`);
  zip.file("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`);
  const escapeXml = (value: string) =>
    value
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const cell = (ref: string, value: string) =>
    `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
  zip.file("xl/worksheets/sheet1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">${cell("A1", "No")}${cell("B1", "Aktivitas")}${cell("C1", "Hasil/Expected")}${cell("D1", "PIC")}</row>
    <row r="2">${cell("A2", "1")}${cell("B2", "Skenario tanpa tanggal")}${cell("C2", "Hasil tanpa tanggal")}${cell("D2", "")}</row>
  </sheetData>
</worksheet>`);

  return zip.generateAsync({ type: "nodebuffer" });
}

function pdfBorderStressDraft() {
  const base = completeDraft();
  const scenario = base.appendixScenarios[0];

  return {
    ...base,
    developmentRows: [
      { id: "development-alpha", item: richText("Pengembangan Alpha"), description: richText("Keterangan Alpha") },
      { id: "development-beta", item: richText("Pengembangan Beta"), description: richText("Keterangan Beta") },
    ],
    activities: [
      { id: "activity-alpha", startDate: "2026-07-02", endDate: "2026-07-03", owner: "PIC Alpha", activity: richText("Aktivitas Alpha") },
      { id: "activity-beta", startDate: "2026-07-31", endDate: "2026-07-31", owner: "PIC Beta", activity: richText("Aktivitas Beta") },
    ],
    appendixScenarios: [
      { ...scenario, id: "border-a1", dateGroupId: "border-date-a", sectionGroupId: "border-section-a", startDate: "2026-07-09", endDate: "2026-07-10", section: "Bagian Alpha", scenario: richText("Skenario Alpha 1"), expectedResult: richText("Hasil Alpha 1"), pic: "PIC Alpha" },
      { ...scenario, id: "border-a2", dateGroupId: "border-date-a", sectionGroupId: "border-section-a", startDate: "2026-07-09", endDate: "2026-07-10", section: "Bagian Alpha", scenario: richText("Skenario Alpha 2"), expectedResult: richText("Hasil Alpha 2"), pic: "PIC Alpha 2" },
      { ...scenario, id: "border-b1", dateGroupId: "border-date-a", sectionGroupId: "border-section-b", startDate: "2026-07-09", endDate: "2026-07-10", section: "Bagian Beta", scenario: richText("Skenario Beta 1"), expectedResult: richText("Hasil Beta 1"), pic: "PIC Beta" },
      { ...scenario, id: "border-b2", dateGroupId: "border-date-a", sectionGroupId: "border-section-b", startDate: "2026-07-09", endDate: "2026-07-10", section: "Bagian Beta", scenario: richText("Skenario Beta 2"), expectedResult: richText("Hasil Beta 2"), pic: "PIC Beta 2" },
      { ...scenario, id: "border-c1", dateGroupId: "border-date-b", sectionGroupId: "border-section-c", startDate: "2026-07-30", endDate: "2026-07-30", section: "Bagian Gamma", scenario: richText("Skenario Gamma 1"), expectedResult: richText("Hasil Gamma 1"), pic: "PIC Gamma" },
      { ...scenario, id: "border-c2", dateGroupId: "border-date-b", sectionGroupId: "border-section-c", startDate: "2026-07-30", endDate: "2026-07-30", section: "Bagian Gamma", scenario: richText("Skenario Gamma 2"), expectedResult: richText("Hasil Gamma 2"), pic: "PIC Gamma 2" },
    ],
  };
}

async function selectDraftFile(page: Page, payload: unknown) {
  await page.locator("[data-draft-import-input]").setInputFiles({
    name: "draft.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(payload)),
  });
}

async function importDraft(page: Page, payload: unknown) {
  await selectDraftFile(page, payload);
  const comments = (payload as { reviewComments?: unknown } | null)?.reviewComments;
  if (Array.isArray(comments) && comments.length) {
    await page
      .getByRole("dialog", { name: "Comment ditemukan" })
      .getByRole("button", { name: "Simpan Comment" })
      .click();
  }
}

async function documentXmlFrom(download: Download) {
  const parts = await docxPartsFrom(download);
  return parts.xml;
}

function documentTables(xml: string) {
  return xml.match(/<w:tbl>[\s\S]*?<\/w:tbl>/g) ?? [];
}

function documentTableAround(xml: string, marker: string) {
  const markerIndex = xml.indexOf(marker);
  expect(markerIndex).toBeGreaterThan(-1);
  const tableStart = xml.lastIndexOf("<w:tbl>", markerIndex);
  const tableEnd = xml.indexOf("</w:tbl>", markerIndex) + "</w:tbl>".length;
  expect(tableStart).toBeGreaterThan(-1);
  expect(tableEnd).toBeGreaterThan(tableStart);
  return xml.slice(tableStart, tableEnd);
}

const TABLE_BORDER_EDGES = ["top", "left", "bottom", "right", "insideH", "insideV"];
type TestCellBorderEdge = "top" | "left" | "bottom" | "right";

type TestBorderCell = {
  start: number;
  end: number;
  merge: "none" | "restart" | "continue";
  edges: Set<TestCellBorderEdge>;
};

function xmlAttribute(xml: string, name: string) {
  return xml.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? "";
}

function parsePhysicalBorderTable(table: string) {
  const grid = [...table.matchAll(/<w:gridCol w:w="(\d+)"\/>/g)].map((match) => Number(match[1]));
  const rows = (table.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) ?? []).map((rowXml) => {
    let column = 0;
    const cells = (rowXml.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) ?? []).map((cellXml) => {
      const properties = cellXml.match(/<w:tcPr\b[\s\S]*?<\/w:tcPr>/)?.[0] ?? "";
      const spanXml = properties.match(/<w:gridSpan\b[^>]*\/>/)?.[0] ?? "";
      const span = Math.max(1, Number.parseInt(xmlAttribute(spanXml, "w:val"), 10) || 1);
      const mergeXml = properties.match(/<w:vMerge\b[^>]*\/>/)?.[0] ?? "";
      const merge = !mergeXml
        ? "none"
        : xmlAttribute(mergeXml, "w:val") === "restart" ? "restart" : "continue";
      const bordersXml = properties.match(/<w:tcBorders\b[\s\S]*?<\/w:tcBorders>/)?.[0] ?? "";
      const edges = new Set<TestCellBorderEdge>();
      for (const match of bordersXml.matchAll(/<w:(top|left|bottom|right)\b[^>]*\/>/g)) {
        const edge = match[1] as TestCellBorderEdge;
        expect(match[0]).toMatch(/w:val="single"/);
        expect(match[0]).toMatch(/w:sz="8"/);
        expect(match[0]).toMatch(/w:space="0"/);
        expect(match[0]).toMatch(/w:color="000000"/);
        edges.add(edge);
      }
      expect(bordersXml).not.toMatch(/<w:(?:insideH|insideV)\b/);
      const cell = { start: column, end: column + span, merge, edges } as TestBorderCell;
      column += span;
      return cell;
    });
    return cells;
  });

  return { grid, rows };
}

function expectPhysicalBorderOwnership(table: string) {
  const { grid, rows } = parsePhysicalBorderTable(table);
  expect(grid.length).toBeGreaterThan(0);
  const horizontal = new Map<string, string[]>();
  const vertical = new Map<string, string[]>();
  const add = (map: Map<string, string[]>, key: string, owner: string) => {
    map.set(key, [...(map.get(key) ?? []), owner]);
  };

  rows.forEach((row, rowIndex) => {
    row.forEach((cell, cellIndex) => {
      const owner = `r${rowIndex}c${cellIndex}`;
      for (const edge of cell.edges) {
        if (edge === "top") {
          for (let column = cell.start; column < cell.end; column += 1) add(horizontal, `${rowIndex}:${column}`, `${owner}:top`);
        } else if (edge === "bottom") {
          for (let column = cell.start; column < cell.end; column += 1) add(horizontal, `${rowIndex + 1}:${column}`, `${owner}:bottom`);
        } else if (edge === "left") {
          add(vertical, `${rowIndex}:${cell.start}`, `${owner}:left`);
        } else if (edge === "right") {
          add(vertical, `${rowIndex}:${cell.end}`, `${owner}:right`);
        }
      }
      if (cell.merge === "continue") expect(cell.edges).not.toContain("top");
      if (cell.end - cell.start > 1) {
        for (let column = cell.start + 1; column < cell.end; column += 1) {
          expect(vertical.has(`${rowIndex}:${column}`)).toBe(false);
        }
      }
    });
  });

  const cellAt = (row: TestBorderCell[] | undefined, column: number) =>
    row?.find((cell) => cell.start <= column && column < cell.end);

  for (let rowIndex = 0; rowIndex <= rows.length; rowIndex += 1) {
    for (let column = 0; column < grid.length; column += 1) {
      const owners = horizontal.get(`${rowIndex}:${column}`) ?? [];
      expect(owners.length, `horizontal ${rowIndex}:${column}`).toBeLessThanOrEqual(1);
      if (rowIndex === 0 || rowIndex === rows.length) {
        expect(owners.length, `outer horizontal ${rowIndex}:${column}`).toBe(1);
        continue;
      }
      const upper = cellAt(rows[rowIndex - 1], column);
      const lower = cellAt(rows[rowIndex], column);
      const internalMerge = lower?.merge === "continue" && (upper?.merge === "restart" || upper?.merge === "continue");
      expect(owners.length, `shared horizontal ${rowIndex}:${column}`).toBe(internalMerge ? 0 : 1);
    }
  }

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const expectedColumns = new Set([0, grid.length, ...rows[rowIndex].filter((cell) => cell.start > 0).map((cell) => cell.start)]);
    for (const column of expectedColumns) {
      const owners = vertical.get(`${rowIndex}:${column}`) ?? [];
      expect(owners.length, `vertical ${rowIndex}:${column}`).toBe(1);
    }
  }
}

// Word paints shaded-cell margin bands after the borders, so shaded cells carry
// their vertical padding as paragraph spacing and keep zero top/bottom margins.
function expectShadedCellsPaintUnderBorders(table: string, padding: number) {
  const shadedCells = (table.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) ?? []).filter((cell) =>
    /<w:shd\b[^>]*w:fill="D9D9D9"/.test(cell.match(/<w:tcPr\b[\s\S]*?<\/w:tcPr>/)?.[0] ?? ""),
  );
  expect(shadedCells.length).toBeGreaterThan(0);
  for (const cell of shadedCells) {
    const margins = cell.match(/<w:tcMar\b[\s\S]*?<\/w:tcMar>/)?.[0] ?? "";
    expect(margins).toContain('<w:top w:type="dxa" w:w="0"/>');
    expect(margins).toContain('<w:bottom w:type="dxa" w:w="0"/>');
    const paragraphs = cell.match(/<w:p\b[^>]*\/>|<w:p\b[^>]*>[\s\S]*?<\/w:p>/g) ?? [];
    expect(paragraphs.length).toBeGreaterThan(0);
    const spacing = (paragraph = "") => paragraph.match(/<w:spacing\b[^>]*\/>/)?.[0] ?? "";
    expect(spacing(paragraphs[0])).toContain(`w:before="${padding}"`);
    expect(spacing(paragraphs.at(-1))).toContain(`w:after="${padding}"`);
  }
}

function expectStableTableLevelGrid(table: string) {
  const tableProperties = table.match(/<w:tblPr\b[\s\S]*?<\/w:tblPr>/)?.[0] ?? "";
  const tableBorders = tableProperties.match(/<w:tblBorders>[\s\S]*?<\/w:tblBorders>/)?.[0] ?? "";

  expect(tableProperties).not.toContain("<w:tblCellSpacing");
  expect(tableProperties).toContain('<w:tblLayout w:type="fixed"/>');
  expect(tableBorders).toBeTruthy();
  for (const edge of TABLE_BORDER_EDGES) {
    expect(tableBorders).toMatch(new RegExp(`<w:${edge}\\b[^>]*w:val="nil"`));
  }
  expect(tableBorders).not.toMatch(/w:val="single"/);
  expect(table).not.toMatch(/<w:shd\b[^>]*w:fill="FFFFFF"[^>]*\/>/);
  expectShadedCellsPaintUnderBorders(table, 45);
  expectPhysicalBorderOwnership(table);
}

function expectAppendixTableLevelGrid(table: string) {
  const tableProperties = table.match(/<w:tblPr\b[\s\S]*?<\/w:tblPr>/)?.[0] ?? "";
  const tableBorders = tableProperties.match(/<w:tblBorders>[\s\S]*?<\/w:tblBorders>/)?.[0] ?? "";
  expect(tableProperties).not.toContain("<w:tblCellSpacing");
  expect(tableProperties).toContain('<w:tblLayout w:type="fixed"/>');
  expect(tableBorders).toBeTruthy();
  for (const edge of TABLE_BORDER_EDGES) {
    expect(tableBorders).toMatch(new RegExp(`<w:${edge}\\b[^>]*w:val="nil"`));
  }
  expect(tableBorders).not.toMatch(/w:val="single"/);

  const rows = table.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) ?? [];
  expect(rows.length).toBeGreaterThan(0);

  rows.forEach((row) => {
    const cells = row.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) ?? [];
    expect(cells.length).toBeGreaterThan(0);

    cells.forEach((cell) => {
      const properties = cell.match(/<w:tcPr\b[\s\S]*?<\/w:tcPr>/)?.[0] ?? "";
      expect(properties).not.toMatch(/<w:shd\b[^>]*w:fill="FFFFFF"[^>]*\/>/);
      const shading = properties.match(/<w:shd\b[^>]*\/>/)?.[0] ?? "";
      if (shading) expect(shading).toContain('w:fill="D9D9D9"');
    });
  });
  expectShadedCellsPaintUnderBorders(table, 30);
  expectPhysicalBorderOwnership(table);
}

async function docxPartsFrom(download: Download) {
  const path = await download.path();
  expect(path).toBeTruthy();

  const zip = await JSZip.loadAsync(await readFile(path as string));
  const xml = await zip.file("word/document.xml")?.async("string");
  const rels = await zip.file("word/_rels/document.xml.rels")?.async("string");
  const styles = await zip.file("word/styles.xml")?.async("string");
  expect(xml).toBeTruthy();
  expect(rels).toBeTruthy();
  expect(styles).toBeTruthy();
  return { xml: xml as string, rels: rels as string, styles: styles as string };
}

async function docxHeaderXmlFrom(download: Download) {
  const path = await download.path();
  expect(path).toBeTruthy();

  const zip = await JSZip.loadAsync(await readFile(path as string));
  const headerNames = Object.keys(zip.files).filter((name) =>
    /^word\/header\d+\.xml$/.test(name),
  );
  return Promise.all(
    headerNames.map(async (name) => ({
      name,
      xml: (await zip.file(name)?.async("string")) ?? "",
    })),
  );
}

test("updates generated perihal from metadata", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await page.getByLabel("Nama Project").fill("Project Smoke Test");

  await expect(page.locator("aside").getByText("Verifikasi Pilot Implementasi Project Smoke Test", { exact: true }).first()).toBeVisible();
  await expect(page.locator("aside")).toContainText("Sehubungan dengan akan dilakukannya Verifikasi Pilot Implementasi Project Smoke Test,");
  await expect(page.locator("aside")).not.toContainText("dilakukannya Verifikasi Verifikasi");
});

test("uses Memo Generator as the browser title", async ({ page }) => {
  await page.goto("http://localhost:3002");

  await expect(page).toHaveTitle("Memo Generator");
});

test("shows memo generator credit at page end", async ({ page }) => {
  await page.goto("http://localhost:3002");

  await expect(page.getByText("Developed by Alex Surya Marcelo (UAT - A) • Memo Generator")).toBeVisible();
});

test("draft import asks whether comments should be kept", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const imported = draftWithReviewComments();

  await selectDraftFile(page, imported);

  const dialog = page.getByRole("dialog", { name: "Comment ditemukan" });
  const removeComments = dialog.getByRole("button", { name: "Hapus Comment" });
  const keepComments = dialog.getByRole("button", { name: "Simpan Comment" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(
    "Draft yang akan dimuat mengandung comment. Apakah Anda ingin tetap menyimpan comment tersebut di dalam dokumen?",
  );
  await expect(keepComments).toBeFocused();
  await expect(page.getByLabel("Nama Project")).not.toHaveValue(
    imported.metadata.projectName,
  );

  const removeBox = await removeComments.boundingBox();
  const keepBox = await keepComments.boundingBox();
  expect(removeBox?.x).toBeLessThan(keepBox?.x ?? 0);

  await page.keyboard.press("Tab");
  await expect(removeComments).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(keepComments).toBeFocused();
  await keepComments.click();

  await expect(page.getByLabel("Nama Project")).toHaveValue(imported.metadata.projectName);
  await page.getByRole("button", { name: "Komentar Review" }).click();
  await expect(page.getByText("Komentar project dari draft", { exact: true })).toBeVisible();
  await expect(page.getByText("Komentar PIC dari draft", { exact: true })).toBeVisible();
});

test("draft import can remove comments while retaining collaboration history", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const imported = draftWithReviewComments();

  await selectDraftFile(page, imported);
  await page
    .getByRole("dialog", { name: "Comment ditemukan" })
    .getByRole("button", { name: "Hapus Comment" })
    .click();

  await expect(page.getByLabel("Nama Project")).toHaveValue(imported.metadata.projectName);
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const downloadPath = await (await downloadPromise).path();
  expect(downloadPath).toBeTruthy();
  const exported = JSON.parse(await readFile(downloadPath as string, "utf8")) as {
    reviewComments: unknown[];
    reviewAuditLog: Array<{ action: string }>;
  };

  expect(exported.reviewComments).toEqual([]);
  expect(exported.reviewAuditLog).toEqual([
    expect.objectContaining({ action: "collaboration-started" }),
  ]);
});

test("MOM scenario import replaces the completely empty appendix placeholder", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await expect(page.locator("[data-scenario-row]")).toHaveCount(1);

  await page.locator("[data-scenario-import-input]").setInputFiles({
    name: "mom.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(momScenarioPayload())),
  });

  await expect(page.locator("[data-scenario-row]")).toHaveCount(3);
  await expect(page.locator("[data-scenario-row]:not([open])")).toHaveCount(0);
  await expect(page.locator("[data-scenario-date-group]")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Tanggal 1 *" })).toContainText("1 Juli 2026");
  await expect(page.locator('[data-field-id^="scenario-section-"] textarea').first()).toHaveValue("Fitur Alpha");
  await expect(page.getByLabel("Nama Project")).toHaveValue("");
});

test("MOM scenario import appends only appendix scenarios", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());
  const originalProject = await page.getByLabel("Nama Project").inputValue();
  const originalRows = await page.locator("[data-scenario-row]").count();

  await page.locator("[data-scenario-import-input]").setInputFiles({
    name: "mom.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(momScenarioPayload())),
  });

  await expect(page.getByLabel("Nama Project")).toHaveValue(originalProject);
  await expect(page.getByLabel("Jabatan / Unit").first()).toHaveValue("Kepala Operasi Cabang Pluit");
  await expect(page.locator("[data-scenario-row]")).toHaveCount(originalRows + 3);
  await expect(page.locator('[data-field-id^="scenario-section-"] textarea').nth(1)).toHaveValue("Fitur Alpha");
  await expect(page.locator('[data-field-id^="scenario-pic-"] textarea').last()).toHaveValue("");
  await expect(page.getByRole("button", { name: /Tanggal \d+ \*/ }).last()).toContainText("8-9 Juli 2026");
  await expect(page.locator("[data-scenario-row]").last()).toContainText("Langkah Beta");
});

test("invalid MOM scenario import preserves appendix data and reports the error", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());
  const before = await page.locator("[data-scenario-row]").count();

  await page.locator("[data-scenario-import-input]").setInputFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ lampiranState: [] })),
  });

  await expect(page.locator("[data-scenario-row]")).toHaveCount(before);
  await expect(page.locator("[data-scenario-import-error]")).toHaveRole("alert");
  await expect(page.locator("[data-scenario-import-error]")).toContainText(
    "tidak memiliki skenario",
  );
});

test("XLSX scenario import uses the same button and recognizes optional hierarchy", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  await page.locator("[data-scenario-import-input]").setInputFiles({
    name: "skenario.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await xlsxScenarioWorkbook(),
  });

  const dialog = page.getByRole("dialog", { name: "Preview import skenario" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Sheet")).toHaveValue("Skenario Aktif");
  await expect(dialog).toContainText("4 skenario");
  await expect(dialog).toContainText("3 tingkat hierarki");
  await dialog.getByRole("button", { name: "Import 4 skenario" }).click();

  await expect(page.locator("[data-scenario-row]")).toHaveCount(5);
  await expect(page.locator("[data-scenario-row]:not([open])")).toHaveCount(0);
  await expect(page.getByText("Bagian A", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Subbagian A.1", { exact: true })).toBeVisible();
  await expect(page.getByText("Sub-subbagian A.1.1", { exact: true })).toBeVisible();
  await expect(page.locator("aside").getByText("Kondisi Khusus", { exact: true })).toBeVisible();
  await expect(page.locator("aside").getByText("Skenario kedua", { exact: true })).toBeVisible();

  const shiftedResult = page.locator("aside .preview-rich-text").filter({ hasText: "Hasil langsung" }).first();
  await expect(shiftedResult.locator("br")).toHaveCount(1);
  await expect(page.locator("aside .preview-rich-text ul li").filter({ hasText: "Input nomor CIN Organisasi" })).toBeVisible();
  await expect(page.locator("aside .preview-rich-text ul li").filter({ hasText: "Tekan F12" })).toBeVisible();
  await expect(page.locator("aside .preview-rich-text ol li").filter({ hasText: "Validasi pertama" })).toBeVisible();
  await expect(page.locator("aside .preview-rich-text ol li").filter({ hasText: "Validasi kedua" })).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const download = await downloadPromise;
  const xml = await documentXmlFrom(download);
  const plainXmlText = xml.replace(/<[^>]+>/g, "");
  expect(xml).toContain("<w:br");
  expect(plainXmlText).toContain("Input nomor CIN Organisasi");
  expect(plainXmlText).toContain("Validasi pertama");
  const numbering = await numberingXmlFrom(download);
  expect(numberingLevelFor(xml, numbering, "Input nomor CIN Organisasi")).toContain('<w:numFmt w:val="bullet"/>');
  expect(numberingLevelFor(xml, numbering, "Validasi pertama")).toContain('<w:numFmt w:val="decimal"/>');
});

test("XLSX scenario import recognizes a standalone merged date row", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await page.locator("[data-scenario-import-input]").setInputFiles({
    name: "skenario.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await xlsxScenarioWorkbook(),
  });

  const dialog = page.getByRole("dialog", { name: "Preview import skenario" });
  await dialog.getByLabel("Sheet").selectOption("Skenario Lain");
  await expect(dialog).toContainText("1 skenario");
  await expect(dialog).toContainText("0 baris dilewati");
  await dialog.getByRole("button", { name: "Import 1 skenario" }).click();

  await expect(page.locator("[data-scenario-row]")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Tanggal 1 *" })).toContainText("9-12 Juni 2026");
  await expect(page.locator("aside")).toContainText("Skenario sheet lain");
});

test("XLSX import keeps Alt+Enter soft breaks and preserves the incoming section letter", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await page.locator("[data-scenario-import-input]").setInputFiles({
    name: "break.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await xlsxBreakAndSectionWorkbook(),
  });

  const dialog = page.getByRole("dialog", { name: "Preview import skenario" });
  await dialog.getByRole("button", { name: "Import 1 skenario" }).click();

  await expect(page.locator("[data-scenario-row]")).toHaveCount(1);
  await expect(page.getByText("Bagian D", { exact: true }).first()).toBeVisible();
  const shiftedResult = page.locator("aside .preview-rich-text").filter({ hasText: "Langkah satu alias" }).first();
  await expect(shiftedResult.locator("br")).toHaveCount(1);
});

test("undated XLSX import appends under the memo's last existing date without creating a new date", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());
  const before = await page.locator("[data-scenario-date-group]").count();

  await page.locator("[data-scenario-import-input]").setInputFiles({
    name: "undated.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await xlsxUndatedWorkbook(),
  });

  const dialog = page.getByRole("dialog", { name: "Preview import skenario" });
  await dialog.getByRole("button", { name: "Import 1 skenario" }).click();
  await expect(page.locator("[data-scenario-date-group]")).toHaveCount(before);
  await expect(page.locator("#appendix-scenario-groups")).toContainText("Skenario tanpa tanggal");
});

test("optional scenario hierarchy exposes minimalist contextual add actions", async ({ page }) => {
  await page.goto("http://localhost:3002");

  const firstSection = page.locator("[data-scenario-heading-level='1']").first();
  const subbagianButton = firstSection.getByRole("button", { name: "Tambah subbagian" });
  await expect(subbagianButton).toHaveClass(/bg-\[#eef4fa\]/);
  await subbagianButton.click();
  const firstSubsection = page.locator("[data-scenario-heading-level='2']").first();
  await expect(firstSubsection.getByText("Subbagian A.1", { exact: true })).toBeVisible();

  await firstSubsection.getByRole("button", { name: "Tambah sub-subbagian" }).click();
  const firstSubsubsection = page.locator("[data-scenario-heading-level='3']").first();
  await expect(firstSubsubsection.getByText("Sub-subbagian A.1.1", { exact: true })).toBeVisible();
  await expect(firstSubsubsection.getByRole("button", { name: "Tambah skenario" })).toBeVisible();
  await expect(firstSubsubsection.getByRole("button", { name: /Tambah sub/ })).toHaveCount(0);
});

test("scenario template downloads from the appendix toolbar", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download template skenario XLSX" }).click();
  expect((await downloadPromise).suggestedFilename()).toBe("Template Skenario untuk MEMO_AXM.xlsx");
});

test("editing a letter re-bases subbagian and sub-subbagian letters in editor, preview, and DOCX", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const base = completeDraft().appendixScenarios[0];
  const relabelPath = (depth: number) => {
    const root = { id: "relabel-root", title: "Bagian Relabel", code: "A" };
    const sub = { id: "relabel-sub", title: "Sub Relabel Anak", code: "A.1" };
    const subsub = { id: "relabel-subsub", title: "Sub Sub Relabel Cucu", code: "A.1.1" };
    if (depth === 1) return [root];
    if (depth === 2) return [root, sub];
    return [root, sub, subsub];
  };

  await importDraft(page, {
    ...completeDraft(),
    appendixScenarios: [1, 2, 3].map((depth) => ({
      ...base,
      id: `relabel-row-${depth}`,
      dateGroupId: "relabel-date",
      sectionGroupId: "relabel-root",
      section: "Bagian Relabel",
      headingPath: relabelPath(depth),
      scenario: richText(`Skenario relabel ${depth}`),
      expectedResult: richText(`Hasil relabel ${depth}`),
    })),
  });

  const letterBox = (fieldId: string) => page.locator(`[data-field-id="${fieldId}"] input`).first();
  const sectionLetter = letterBox("scenario-section-relabel-row-1");
  const subLetter = letterBox("scenario-heading-relabel-sub");
  const subSubLetter = letterBox("scenario-heading-relabel-subsub");

  await expect(sectionLetter).toHaveValue("A");
  await expect(subLetter).toHaveValue("A.1");
  await expect(subSubLetter).toHaveValue("A.1.1");

  await sectionLetter.fill("C");
  await sectionLetter.blur();
  await expect(sectionLetter).toHaveValue("C");
  await expect(subLetter).toHaveValue("C.1");
  await expect(subSubLetter).toHaveValue("C.1.1");

  await subLetter.fill("4");
  await subLetter.blur();
  await expect(subLetter).toHaveValue("C.4");
  await expect(subSubLetter).toHaveValue("C.4.1");
  await expect(page.locator("[data-scenario-heading-level='3']").first().getByText("Sub-subbagian C.4.1", { exact: true }))
    .toBeVisible();

  const appendixTable = page.locator('aside article[data-page-kind="appendix"] table').last();
  const headingRow = (title: string) => appendixTable
    .getByText(title, { exact: true })
    .locator("xpath=ancestor::tr[1]");
  await expect(headingRow("Bagian Relabel").locator("td").first()).toHaveText("C");
  await expect(headingRow("Sub Relabel Anak").locator("td").first()).toHaveText("C.4");
  await expect(headingRow("Sub Sub Relabel Cucu").locator("td").first()).toHaveText("C.4.1");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const appendixXml = documentTableAround(
    await documentXmlFrom(await downloadPromise),
    ">Hasil/Keterangan</w:t>",
  );
  const docxRow = (title: string) => {
    const textIndex = appendixXml.indexOf(title);
    expect(textIndex).toBeGreaterThan(-1);
    return appendixXml.slice(
      appendixXml.lastIndexOf("<w:tr", textIndex),
      appendixXml.indexOf("</w:tr>", textIndex) + "</w:tr>".length,
    );
  };
  expect(docxRow("Bagian Relabel")).toContain(">C</w:t>");
  expect(docxRow("Sub Relabel Anak")).toContain(">C.4</w:t>");
  expect(docxRow("Sub Sub Relabel Cucu")).toContain(">C.4.1</w:t>");
});

test("bulk appendix delete cascades from a date and requires confirmation", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const baseRow = completeDraft().appendixScenarios[0];
  await importDraft(page, {
    ...completeDraft(),
    appendixScenarios: [
      {
        ...baseRow,
        id: "bulk-delete-a",
        headingPath: [{ id: "bulk-heading", title: "Bagian Bulk" }],
        sectionGroupId: "bulk-heading",
        section: "Bagian Bulk",
        scenario: richText("Skenario A"),
      },
      {
        ...baseRow,
        id: "bulk-delete-b",
        headingPath: [{ id: "bulk-heading", title: "Bagian Bulk" }],
        sectionGroupId: "bulk-heading",
        section: "Bagian Bulk",
        scenario: richText("Skenario B"),
      },
    ],
  });

  const panel = page.locator("section").filter({
    has: page.getByRole("heading", { name: "Lampiran Skenario" }),
  }).first();
  await panel.locator("[data-appendix-bulk-delete]").click();
  await expect(panel.locator("[data-scenario-delete-checkbox]")).toHaveCount(4);
  await panel.getByRole("checkbox", { name: "Pilih skenario 1" }).check();
  await expect(panel.getByRole("checkbox", { name: "Pilih skenario 1" })).toBeChecked();
  await expect(panel.getByRole("checkbox", { name: "Pilih skenario 2" })).not.toBeChecked();
  await expect(panel.getByRole("checkbox", { name: "Pilih bagian A" })).not.toBeChecked();
  await expect(panel.getByRole("checkbox", { name: "Pilih tanggal 1" })).not.toBeChecked();
  await panel.getByRole("checkbox", { name: "Pilih skenario 1" }).uncheck();
  await panel.getByRole("checkbox", { name: "Pilih bagian A" }).check();
  await expect(panel.getByRole("checkbox", { name: "Pilih bagian A" })).toBeChecked();
  await expect(panel.getByRole("checkbox", { name: "Pilih skenario 1" })).toBeChecked();
  await expect(panel.getByRole("checkbox", { name: "Pilih skenario 2" })).toBeChecked();
  await expect(panel.getByRole("checkbox", { name: "Pilih tanggal 1" })).not.toBeChecked();
  await panel.getByRole("checkbox", { name: "Pilih bagian A" }).uncheck();
  await panel.getByRole("checkbox", { name: "Pilih tanggal 1" }).check();
  await expect(panel.getByRole("checkbox", { name: "Pilih bagian A" })).toBeChecked();
  await expect(panel.locator("[data-appendix-bulk-delete-status]")).toContainText("2 skenario dipilih");
  await panel.locator("[data-appendix-bulk-delete]").click();
  await expect(page.locator("[data-appendix-delete-confirm]")).toContainText("2 skenario");
  await page.locator("[data-appendix-delete-cancel]").click();
  await expect(page.locator("[data-scenario-row]")).toHaveCount(2);
  await panel.locator("[data-appendix-bulk-delete-cancel]").click();
  await panel.locator("[data-appendix-bulk-delete]").click();
  await panel.getByRole("checkbox", { name: "Pilih tanggal 1" }).check();
  await panel.locator("[data-appendix-bulk-delete]").click();
  await page.locator("[data-appendix-delete-confirm-action]").click();
  await expect(page.locator("[data-scenario-row]")).toHaveCount(1);
});

test("contextual scenario add buttons insert inside their own hierarchy level", async ({ page }) => {
  await page.goto("http://localhost:3002");

  await page.locator("[data-scenario-import-input]").setInputFiles({
    name: "skenario.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await xlsxScenarioWorkbook(),
  });
  await page.getByRole("dialog", { name: "Preview import skenario" })
    .getByRole("button", { name: "Import 4 skenario" })
    .click();

  const dateGroup = page.locator("[data-scenario-date-group]").first();
  await dateGroup.locator('[data-scenario-add="date-scenario"]').click();
  const rootScenario = dateGroup.locator("[data-scenario-row]").first();
  await rootScenario.locator('[data-field-id^="scenario-text-"] .ProseMirror').click();
  await page.keyboard.type("Skenario level tanggal baru");

  const firstSection = dateGroup.locator("[data-scenario-heading-level='1']").first();
  await firstSection.locator('[data-scenario-add="section-scenario"]').click();
  const directSectionScenario = firstSection.locator("[data-scenario-row]").nth(1);
  await directSectionScenario.locator('[data-field-id^="scenario-text-"] .ProseMirror').click();
  await page.keyboard.type("Skenario level bagian baru");

  const firstSubsection = firstSection.locator("[data-scenario-heading-level='2']").first();
  await firstSubsection.locator('[data-scenario-add="heading-2-scenario"]').click();
  const directSubsectionScenario = firstSubsection.locator("[data-scenario-row]").nth(1);
  await directSubsectionScenario.locator('[data-field-id^="scenario-text-"] .ProseMirror').click();
  await page.keyboard.type("Skenario level subbagian baru");

  const appendixText = await page.locator('aside article[data-page-kind="appendix"]').first().textContent() ?? "";
  expect(appendixText.indexOf("Skenario level tanggal baru")).toBeLessThan(
    appendixText.indexOf("Skenario langsung"),
  );
  expect(appendixText.indexOf("Skenario level bagian baru")).toBeLessThan(
    appendixText.indexOf("Verifikasi Input"),
  );
  expect(appendixText.indexOf("Skenario level subbagian baru")).toBeLessThan(
    appendixText.indexOf("Kondisi Khusus"),
  );
});

test("imported MOM PIC remains mandatory for DOCX export", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());
  await page.locator("[data-scenario-import-input]").setInputFiles({
    name: "mom.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(momScenarioPayload())),
  });

  const downloadPromise = page.waitForEvent("download", { timeout: 1200 }).catch(() => null);
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();

  expect(await downloadPromise).toBeNull();
  await expect(page.locator("[data-validation-panel]")).toContainText(
    "Lampiran Skenario 2: PIC",
  );
});

test("preview renders URL akses as clickable link", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const link = page.locator("aside a", { hasText: "https://bdswebg2-pilot" }).first();
  await expect(link).toHaveAttribute(
    "href",
    "https://bdswebg2-pilot.intra.bca.co.id:63144/#/auth/login",
  );
});

test("exports DOCX from current draft", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("Memo Verifikasi Pilot Implementasi (BDS Web Gen 2 versi 4 3 0).docx");

  const { xml, rels } = await docxPartsFrom(download);
  const headingTable = documentTables(xml)[0];
  expect(headingTable).toContain('w:val="nil"');
  expect(headingTable).not.toContain('w:val="none"');
  expect(headingTable).not.toMatch(/<w:(?:tblBorders|tcBorders)>[\s\S]*?w:val="single"/);
  const attachmentIndex = xml.indexOf("Draft SE Perihal: Pengembangan Pembukaan Rekening Giro Badan");
  const attachmentParagraph = xml.slice(
    xml.lastIndexOf("<w:p>", attachmentIndex),
    xml.indexOf("</w:p>", attachmentIndex) + "</w:p>".length,
  );
  expect(attachmentParagraph).toContain('<w:tab w:val="left" w:pos="300"/>');
  expect(attachmentParagraph).toContain('<w:ind w:left="300" w:hanging="300"/>');
  expect(attachmentParagraph).toContain("<w:tab/>");
  expect(xml).toMatch(/<w:t[^>]*>Nama PIC \u2013 pic@example\.com<\/w:t>/);
  expect(xml).toMatch(/<w:t[^>]*>Kepala KCU Pluit<\/w:t>/);
  expect(xml).not.toContain('<w:type w:val="continuous"/>');
  expect(xml).toContain('<w:type w:val="nextPage"/>');
  expect(xml).not.toContain('w:type="page"');
  expect(xml).toContain("<w:hyperlink");
  expect(rels).toContain('Target="https://bdswebg2-pilot.intra.bca.co.id:63144/#/auth/login"');

  const urlIndex = xml.indexOf("https://bdswebg2-pilot");
  expect(urlIndex).toBeGreaterThan(-1);
  const urlContext = xml.slice(Math.max(0, urlIndex - 800), urlIndex + 300);
  expect(urlContext).toContain('<w:u w:val="single"/>');

  const continuationIndex = xml.indexOf("Perihal:  </w:t>");
  expect(continuationIndex).toBeGreaterThan(-1);
  const continuationContext = xml.slice(Math.max(0, continuationIndex - 900), continuationIndex + 100);
  expect(continuationContext).toContain("<w:pageBreakBefore/>");
  expect(continuationContext).toContain('<w:t xml:space="preserve"></w:t>');
});

test("DOCX list rows use the same fixed bullet column as preview", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    recipients: [
      completeDraft().recipients[0],
      {
        id: "recipient-second",
        gender: "Ibu",
        name: "Praptiwi",
        position: "Experience Design - Loan Operations & Credit Process Bureau Head B",
      },
    ],
    contacts: [
      completeDraft().contacts[0],
      { id: "contact-second", name: "Alvyn", email: "alvyn@example.com" },
    ],
    ccRecipients: [
      completeDraft().ccRecipients[0],
      {
        id: "cc-second",
        gender: "",
        name: "",
        position: "Operation Strategy & Design Bureau F",
      },
    ],
  });

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const download = await downloadPromise;
  const xml = await documentXmlFrom(download);
  const paragraphContaining = (text: string) => {
    const textIndex = xml.indexOf(text);
    expect(textIndex).toBeGreaterThan(-1);
    return xml.slice(
      xml.lastIndexOf("<w:p>", textIndex),
      xml.indexOf("</w:p>", textIndex) + "</w:p>".length,
    );
  };

  for (const text of [
    "Kepala Operasi Cabang Pluit",
    "Draft SE Perihal: Pengembangan Pembukaan Rekening Giro Badan",
    "Nama PIC",
  ]) {
    const paragraphXml = paragraphContaining(text);
    // Heading paragraphs now start at their own column (no 11-twip nudge), so
    // the hanging list offset is also the full text offset.
    const expectedPosition = 300;
    expect(paragraphXml).toContain(
      `<w:tab w:val="left" w:pos="${expectedPosition}"/>`,
    );
    expect(paragraphXml).toContain(
      `<w:ind w:left="${expectedPosition}" w:hanging="300"/>`,
    );
    expect(paragraphXml).toContain("<w:tab/>");
  }

  const ccParagraph = paragraphContaining("Kepala KCU Pluit");
  const ccPosition = BODY_COLUMN_INDENT + 300;
  expect(ccParagraph).toContain(`<w:tab w:val="left" w:pos="${ccPosition}"/>`);
  expect(ccParagraph).toContain(
    `<w:ind w:left="${ccPosition}" w:right="0" w:hanging="300"/>`,
  );
  expect(ccParagraph).toContain("<w:tab/>");

  expect(paragraphContaining("U.p. Yth. Ibu Agustina")).toContain(
    '<w:ind w:left="300"/>',
  );
  expect(paragraphContaining("U.p. Yth. Bapak Verry Iskandar")).toContain(
    `<w:ind w:left="${ccPosition}" w:right="0"/>`,
  );
});

test("uses validation content controls in every memo header", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const headers = await docxHeaderXmlFrom(await downloadPromise);
  const memoHeaders = headers.filter(({ xml }) => xml.includes("No Memo"));

  expect(memoHeaders.length).toBeGreaterThan(0);
  for (const { xml } of memoHeaders) {
    expect(xml).toContain('<w:alias w:val="Nomor"/>');
    expect(xml).toContain('<w:tag w:val="Nomor"/>');
    expect(xml).toContain('<w:alias w:val="TanggalRelease"/>');
    expect(xml).toContain('<w:tag w:val="TanggalRelease"/>');
  }
});

test("uses conditional numbering columns in memo tables", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const developmentTable = page.locator("aside table").filter({ hasText: "Pengembangan" }).first();
  const activityTable = page.locator("aside table").filter({ hasText: "Aktivitas" }).first();
  await expect(developmentTable.getByRole("columnheader", { name: "No." })).toHaveCount(0);
  await expect(activityTable.getByRole("columnheader", { name: "No." })).toHaveCount(0);

  await importDraft(page, {
    ...completeDraft(),
    developmentRows: [
      ...completeDraft().developmentRows,
      { id: "development-2", item: richText("Pengembangan 2"), description: richText("Keterangan 2") },
    ],
    activities: [
      ...completeDraft().activities,
      {
        id: "activity-2",
        startDate: "2026-05-22",
        endDate: "2026-05-22",
        owner: "Tim APV",
        activity: richText("Aktivitas 2"),
      },
    ],
  });
  await page.getByRole("button", {name: "Ganti draft", exact: true}).click();

  await expect(
    page.locator("aside table").filter({ hasText: "Pengembangan" }).first().getByRole("columnheader", { name: "No." }),
  ).toHaveCount(1);
  await expect(
    page.locator("aside table").filter({ hasText: "Aktivitas" }).first().getByRole("columnheader", { name: "No." }),
  ).toHaveCount(1);
});

test("renders single attachment, contact, and cc without bullets", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    attachments: "Skenario Pilot Implementasi BDS Web Gen 2 versi 4.3.0",
  });

  const attachmentSection = page
    .locator("aside section")
    .filter({ has: page.getByRole("heading", { name: "Lampiran", exact: true }) })
    .first();
  const contactSection = page
    .locator("aside section")
    .filter({ has: page.getByRole("heading", { name: "PIC yang Dapat Dihubungi", exact: true }) })
    .first();
  const ccBlock = page.locator("aside").getByText("Tembusan:", { exact: true }).locator("..");
  await expect(attachmentSection).toContainText(
    "Bersama dengan memo ini dilampirkan Skenario Pilot Implementasi BDS Web Gen 2 versi 4.3.0.",
  );
  await expect(attachmentSection).not.toContainText("- Skenario Pilot Implementasi BDS Web Gen 2 versi 4.3.0");
  await expect(contactSection).not.toContainText("- Nama PIC");
  await expect(ccBlock).not.toContainText("- Kepala KCU Pluit");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  expect(xml).toContain("Bersama dengan memo ini dilampirkan Skenario Pilot Implementasi BDS Web Gen 2 versi 4.3.0.");
  expect(xml).not.toMatch(/- {6}Skenario Pilot Implementasi/);
  expect(xml).not.toMatch(/- {6}Nama PIC/);
  expect(xml).not.toMatch(/- {6}Kepala KCU Pluit/);
});

test("preserves bullet and numbered rich text in preview and DOCX", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    developmentRows: [{
      id: "development-list",
      item: richList("bulletList", ["Bullet satu", "Bullet dua"]),
      description: richList("orderedList", ["Nomor satu", "Nomor dua"]),
    }],
  });

  const developmentTable = page.locator("aside table").filter({ hasText: "Pengembangan" }).first();
  await expect(developmentTable.locator("ul li")).toHaveCount(2);
  await expect(developmentTable.locator("ol li")).toHaveCount(2);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const download = await downloadPromise;
  const xml = await documentXmlFrom(download);
  const numbering = await numberingXmlFrom(download);
  expect(numberingLevelFor(xml, numbering, "Bullet satu")).toContain('<w:numFmt w:val="bullet"/>');
  expect(numberingLevelFor(xml, numbering, "Nomor satu")).toContain('<w:numFmt w:val="decimal"/>');
  expect(docxParagraphWith(xml, "Nomor dua")).toContain("<w:numPr>");
});

test("preserves an ordered-list start value in preview and DOCX", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    developmentRows: [{
      id: "development-list-start",
      item: richListFrom("orderedList", 4, ["Keempat", "Kelima"]),
      description: richText("Keterangan"),
    }],
  });

  const previewList = page.locator("aside .preview-rich-text ol").first();
  await expect(previewList).toHaveAttribute("start", "4");
  await expect(previewList).toContainText("Keempat");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const download = await downloadPromise;
  const xml = await documentXmlFrom(download);
  const numbering = await numberingXmlFrom(download);
  expect(numberingLevelFor(xml, numbering, "Keempat")).toContain('<w:start w:val="4"/>');
  expect(docxParagraphWith(xml, "Kelima")).toContain("<w:numPr>");
});

test("bold toolbar button toggles bold and paragraph toolbar button is removed", async ({ page }) => {
  await page.goto("http://localhost:3002");

  const editor = page.locator(".ProseMirror").first();
  const editorShell = editor.locator("..").locator("..");
  await editor.click();
  await page.keyboard.type("Awal ");
  await editorShell.getByRole("button", { name: "Bold" }).click();
  await page.keyboard.type("Tebal");

  expect(await editor.evaluate((node) => node.innerHTML)).toContain(
    "<p>Awal <strong>Tebal</strong></p>",
  );
  await expect(page.getByRole("button", { name: "Paragraph" })).toHaveCount(0);
});

test("bold toolbar applies to typing in an empty editor", async ({ page }) => {
  await page.goto("http://localhost:3002");

  const editor = page.locator(".ProseMirror").first();
  const editorShell = editor.locator("..").locator("..");
  await editor.click();
  await editorShell.getByRole("button", { name: "Bold" }).click();
  await page.keyboard.type("Tebal dari awal");

  expect(await editor.evaluate((node) => node.innerHTML)).toContain(
    "<p><strong>Tebal dari awal</strong></p>",
  );
});

test("bold toolbar applies after clearing all editor content", async ({ page }) => {
  await page.goto("http://localhost:3002");

  const editor = page.locator(".ProseMirror").first();
  const editorShell = editor.locator("..").locator("..");
  await editor.click();
  await page.keyboard.type("Isi lama");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await editorShell.getByRole("button", { name: "Bold" }).click();
  await page.keyboard.type("Tebal pengganti");

  expect(await editor.evaluate((node) => node.innerHTML)).toContain(
    "<p><strong>Tebal pengganti</strong></p>",
  );
});

test("toolbar formatting works from the keyboard without another editor click", async ({ page }) => {
  await page.goto("http://localhost:3002");

  const editor = page.locator(".ProseMirror").first();
  const editorShell = editor.locator("..").locator("..");
  const boldButton = editorShell.getByRole("button", { name: "Bold" });

  await boldButton.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.type("Keyboard bold");

  await expect(editor).toBeFocused();
  expect(await editor.evaluate((node) => node.innerHTML)).toContain(
    "<strong>Keyboard bold</strong>",
  );
});

test("bullet and numbered toolbar buttons format the active editor", async ({ page }) => {
  await page.goto("http://localhost:3002");

  const editors = page.locator(".ProseMirror");
  const bulletEditor = editors.nth(0);
  const numberedEditor = editors.nth(1);

  await bulletEditor.evaluate((node) => (node as HTMLElement).focus());
  await bulletEditor.locator("..").locator("..").getByRole("button", { name: "Bullet list" }).click();
  await page.keyboard.type("Bullet item");
  expect(await bulletEditor.evaluate((node) => node.innerHTML)).toContain("<ul");

  await numberedEditor.evaluate((node) => (node as HTMLElement).focus());
  await numberedEditor.locator("..").locator("..").getByRole("button", { name: "Numbered list" }).click();
  await page.keyboard.type("Numbered item");
  expect(await numberedEditor.evaluate((node) => node.innerHTML)).toContain("<ol");
});

test("Enter creates the next item in bullet and numbered lists", async ({ page }) => {
  await page.goto("http://localhost:3002");

  const editors = page.locator(".ProseMirror");
  const bulletEditor = editors.nth(0);
  const numberedEditor = editors.nth(1);

  await bulletEditor.evaluate((node) => (node as HTMLElement).focus());
  await bulletEditor.locator("..").locator("..").getByRole("button", { name: "Bullet list" }).click();
  await page.keyboard.type("Bullet satu");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Bullet dua");
  expect(await bulletEditor.locator("li").count()).toBe(2);

  await numberedEditor.evaluate((node) => (node as HTMLElement).focus());
  await numberedEditor.locator("..").locator("..").getByRole("button", { name: "Numbered list" }).click();
  await page.keyboard.type("Nomor satu");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Nomor dua");
  expect(await numberedEditor.locator("li").count()).toBe(2);
});

test("Ctrl+Z restores a deleted row", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    developmentRows: [
      ...completeDraft().developmentRows,
      { id: "development-undo", item: richText("Undo row"), description: richText("Undo description") },
    ],
  });

  await expect(page.getByRole("button", { name: "Hapus lingkup" })).toHaveCount(2);
  await page.getByRole("button", { name: "Hapus lingkup" }).first().click();
  await expect(page.getByRole("button", { name: "Hapus lingkup" })).toHaveCount(1);
  await page.keyboard.press("Control+Z");
  await expect(page.getByRole("button", { name: "Hapus lingkup" })).toHaveCount(2);
});

test("Ctrl+Z restores the previous value after leaving any field", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const projectName = page.getByLabel("Nama Project");
  const bureau = page.getByLabel("Bureau UAT");

  await projectName.fill("Nilai awal");
  await projectName.press("Tab");
  await projectName.fill("Nilai baru");
  await projectName.press("Tab");
  await page.keyboard.press("Control+Z");
  await expect(projectName).toHaveValue("Nilai awal");

  await bureau.selectOption("B");
  await bureau.press("Tab");
  await page.keyboard.press("Control+Z");
  await expect(bureau).toHaveValue("A");
});

test("calendar popup escapes sortable row clipping", async ({ page }) => {
  await page.goto("http://localhost:3002");

  await page.locator('[data-field-id^="activity-date-"] button').first().click();
  const calendar = page.locator("[data-date-range-popup]");
  await expect(calendar).toBeVisible();
  await expect(calendar).toHaveCSS("position", "fixed");
});

test("appendix single sections omit lettering per date and fill available page space", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, denseAppendixDraft());

  await expect(page.locator("aside table").getByText("A.", { exact: true })).toHaveCount(0);
  await expect(page.locator("aside table").getByText(/^Bagian [1-3]$/)).toHaveCount(0);
  await expect(page.locator("aside").getByText(/Lampiran - Skenario .*Sambungan/)).toHaveCount(0);
});

test("appendix tables never overflow their preview page", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...denseAppendixDraft(),
    appendixScenarios: Array.from({ length: 2 }, (_, index) => ({
      ...denseAppendixDraft().appendixScenarios[index],
      id: `overflow-scenario-${index}`,
      dateGroupId: "overflow-date",
      sectionGroupId: "overflow-section",
      section: "Bagian overflow",
      scenario: richText(
        `Skenario ${index + 1} ${"dengan uraian panjang ".repeat(180)}`,
      ),
      expectedResult: richText(
        `Hasil ${index + 1} ${"dengan keterangan panjang ".repeat(180)}`,
      ),
    })),
  });

  const pageOverflow = await page
    .locator('aside article[data-page-kind="appendix"] [data-preview-page-content]')
    .evaluateAll((contents) =>
      contents.map((content) => content.scrollHeight - content.clientHeight),
    );

  expect(pageOverflow.length).toBeGreaterThan(1);
  expect(Math.max(...pageOverflow)).toBeLessThanOrEqual(1);
});

test("one appendix section continues across A4 pages without a new section", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const sectionTitle = "Bagian tunggal lintas halaman";
  await importDraft(page, {
    ...completeDraft(),
    appendixScenarios: Array.from({ length: 18 }, (_, index) => ({
      ...completeDraft().appendixScenarios[0],
      id: `single-section-${index}`,
      dateGroupId: "single-date",
      sectionGroupId: "single-section",
      section: sectionTitle,
      scenario: richText(
        `Skenario ${index + 1} dengan langkah verifikasi yang tetap berada pada bagian yang sama.`,
      ),
      expectedResult: richText(
        `Hasil ${index + 1} memastikan tabel dapat berlanjut tanpa membuat bagian baru.`,
      ),
    })),
  });

  const appendixPages = page.locator('aside article[data-page-kind="appendix"]');
  await expect(appendixPages).toHaveCount(2);
  await expect(appendixPages.getByText("A.", { exact: true })).toHaveCount(0);
  await expect(appendixPages.getByText(sectionTitle, { exact: true })).toHaveCount(0);

  const pageOverflow = await appendixPages
    .locator("[data-preview-page-content]")
    .evaluateAll((contents) =>
      contents.map((content) => content.scrollHeight - content.clientHeight),
    );
  expect(Math.max(...pageOverflow)).toBeLessThanOrEqual(1);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  expect(xml).not.toContain(sectionTitle);
  expect((xml.match(/>Hasil\/Keterangan<\/w:t>/g) ?? []).length).toBe(2);
});

test("attachment-sized main content moves to the next A4 page instead of clipping", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const longDescription = [
    "Pengajuan pembukaan rekening giro badan yang dilakukan melalui webform, dapat ditindaklanjuti pada aplikasi BDS Web Gen 2.",
    "Adapun prosesnya adalah sebagai berikut:",
    "1. PIC Badan usaha melakukan pengajuan pembukaan rekening Giro Badan melalui webform.",
    "2. Setelah pengajuan pembukaan rekening Giro Badan selesai melalui webform, maka proses pembukaan rekening akan dilanjutkan ke proses verifikasi kelengkapan dan kesesuaian data antar dokumen pengajuan oleh Biro Customer Account and Pooling Services (APV) di aplikasi SEEDS.",
    "3. Setelah verifikasi kelengkapan dan kesesuaian data antar dokumen selesai, maka proses pembukaan rekening akan dilanjutkan ke proses verifikasi keabsahan dokumen oleh unit Pemeriksa Dokumen Legalitas (PDL) di aplikasi BDS Web Gen 2.",
    "4. Setelah verifikasi keabsahan dokumen selesai, maka proses pembukaan rekening akan dilanjutkan di Cabang melalui Aplikasi BDS Web Gen 2 untuk dilanjutkan ke proses verifikasi usaha badan usaha/badan hukum dan dilanjutkan hingga rekening berhasil terbentuk.",
  ].join("\n");
  await importDraft(page, {
    ...completeDraft(),
    recipients: [
      completeDraft().recipients[0],
      { id: "recipient-two", gender: "Ibu", name: "Praptiwi", position: "Experience Design - Loan Operations & Credit Process Bureau Head B" },
      { id: "recipient-three", gender: "Bapak", name: "Customer Account and Pooling Services", position: "Nurmalia" },
    ],
    developmentRows: [{
      id: "attachment-development",
      item: richText("Penambahan alur pembukaan rekening giro badan pada aplikasi BDS Web Gen 2"),
      description: richText(longDescription),
    }],
    activities: [{
      ...completeDraft().activities[0],
      activity: richText(
        "Melakukan verifikasi transaksi sesuai dengan Skenario Pilot Implementasi BDS Web Gen 2 versi 4.3.0 terlampir",
      ),
      owner: "KCU Pluit, Tim PDL, Tim APV, dan UAT A",
    }],
  });

  const mainPages = page.locator('aside article[data-page-kind="main"]');
  expect(await mainPages.count()).toBeGreaterThan(1);
  const pageOverflow = await mainPages
    .locator("[data-preview-page-content]")
    .evaluateAll((contents) =>
      contents.map((content) => content.scrollHeight - content.clientHeight),
    );
  expect(Math.max(...pageOverflow)).toBeLessThanOrEqual(1);
});

test("Word reflow reserve keeps cant-split development rows on predicted pages", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const developmentRows = [
    {
      id: "word-reflow-1",
      item: richText("Perubahan nama menu Rekening Koran di eService."),
      description: richText("Terdapat perubahan nama menu 'Rekening Koran' menjadi 'Laporan Mutasi Rekening'."),
    },
    {
      id: "word-reflow-2",
      item: richText("Penambahan metode login menggunakan Face Recognition pada menu Laporan Mutasi Rekening di eService."),
      description: richTextWithList(
        "Metode login menggunakan Face Recognition (FR) dapat dilakukan oleh nasabah apabila memenuhi kondisi berikut:",
        "orderedList",
        [
          "Nasabah gagal login menggunakan KTP-el.",
          "Nasabah memiliki foto diri atau keseluruhan foto DIN.",
        ],
      ),
    },
    {
      id: "word-reflow-3",
      item: richText("Perubahan mekanisme input email pada menu Laporan Mutasi Rekening di eService."),
      description: richText("Terdapat layar input email untuk pengiriman hasil mutasi rekening jika opsi yang dipilih cetak + email atau email saja."),
    },
    {
      id: "word-reflow-4",
      item: richText("Penyesuaian layar input nomor rekening yang ingin dicetak pada menu Laporan Mutasi Rekening di eService."),
      description: richText("Terdapat penyesuaian field nomor rekening yang dicetak dan penambahan field nomor rekening sumber dana."),
    },
    {
      id: "word-reflow-5",
      item: richText("Penyesuaian verifikasi tengah transaksi pada menu Laporan Mutasi Rekening di eService."),
      description: richTextWithList(
        "Terdapat penyesuaian verifikasi tengah transaksi yang apabila transaksi nasabah dikenakan biaya, maka verifikasi hanya dapat dilakukan dengan cara berikut.",
        "bulletList",
        [
          "Verifikasi PIN dari kartu Debit/ATM BCA yang digunakan sebagai sumber dana.",
          "Apabila verifikasi PIN gagal dilakukan, maka nasabah akan diminta memasukkan kode transaksi dari aplikasi myBCA mobile/BCA mobile atau kode one-time password (OTP) dari nomor handphone e-Banking yang sudah didaftarkan.",
        ],
      ),
    },
    {
      id: "word-reflow-6",
      item: richText("Penyesuaian proses serah terima dokumen pada menu Laporan Mutasi Rekening di eService."),
      description: richTextWithList(
        "Terdapat penyesuaian proses serah terima dokumen dengan melakukan verifikasi nasabah untuk memastikan bahwa penerima dokumen adalah nasabah yang melakukan transaksi. Adapun caranya sebagai berikut.",
        "bulletList",
        [
          "Verifikasi PIN dari kartu Debit/ATM BCA yang digunakan pada saat proses verifikasi nasabah di tengah transaksi.",
          "Apabila verifikasi PIN gagal dilakukan, maka nasabah akan diminta untuk memasukkan kode transaksi dari aplikasi myBCA mobile/BCA mobile atau kode one-time password (OTP) dari nomor handphone e-Banking yang sudah didaftarkan.",
          "Apabila verifikasi dengan kode transaksi/kode OTP gagal dilakukan, maka dapat dilakukan verifikasi data diri nasabah menggunakan MONICA yang dikirim ke CXO dengan persetujuan minimal eselon 6.",
        ],
      ),
    },
    {
      id: "word-reflow-7",
      item: richText("Penambahan tindak lanjut terkait gagal serah terima pada menu Laporan Mutasi Rekening di eService."),
      description: richText("Terdapat penambahan tindak lanjut terkait gagal serah terima yang dikirim ke MONICA petugas cabang minimal eselon 6."),
    },
  ];

  await importDraft(page, {
    ...completeDraft(),
    recipients: [
      completeDraft().recipients[0],
      { id: "word-recipient-2", gender: "Ibu", name: "Anna Shofa", position: "Kepala Operasi Cabang Kediri" },
      { id: "word-recipient-3", gender: "Ibu", name: "Eka Wilis Damayanti", position: "Kepala Operasi Cabang Sidoarjo" },
      { id: "word-recipient-4", gender: "Ibu", name: "Fransisca Angeline W", position: "Kepala KCP Kramat Jaya" },
      { id: "word-recipient-5", gender: "Ibu", name: "Sisilia Agustina Setio Hudoyo", position: "Kepala KCP Pondok Lestari" },
    ],
    developmentRows,
  });

  const mainPages = page.locator('aside article[data-page-kind="main"]');
  await expect(mainPages.nth(0)).toContainText("Perubahan mekanisme input email");
  await expect(mainPages.nth(0)).not.toContainText("Penyesuaian layar input nomor rekening");
  await expect(mainPages.nth(1)).toContainText("Penyesuaian layar input nomor rekening");
  await expect(mainPages.nth(1)).toContainText("Penyesuaian proses serah terima dokumen");
  await expect(mainPages.nth(1)).not.toContainText("Penambahan tindak lanjut terkait gagal serah terima");
  await expect(mainPages.nth(2)).toContainText("Penambahan tindak lanjut terkait gagal serah terima");

  const pageOverflow = await mainPages
    .locator("[data-preview-page-content]")
    .evaluateAll((contents) =>
      contents.map((content) => content.scrollHeight - content.clientHeight),
    );
  expect(Math.max(...pageOverflow)).toBeLessThanOrEqual(1);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  const firstTable = documentTableAround(xml, "Perubahan nama menu Rekening Koran");
  const secondTable = documentTableAround(xml, "Penyesuaian layar input nomor rekening");
  const thirdTable = documentTableAround(xml, "Penambahan tindak lanjut terkait gagal serah terima");
  expect(firstTable).toContain("Perubahan mekanisme input email");
  expect(firstTable).not.toContain("Penyesuaian layar input nomor rekening");
  expect(secondTable).toContain("Penyesuaian proses serah terima dokumen");
  expect(secondTable).not.toContain("Penambahan tindak lanjut terkait gagal serah terima");
  expect(thirdTable).toContain("Penambahan tindak lanjut terkait gagal serah terima");
});

test("memo source heading includes the dynamic UAT bureau in preview and DOCX", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    metadata: { ...completeDraft().metadata, bureau: "D" },
  });

  const source = "POL Application & User Acceptance Test Bureau D (UAT D)";
  await expect(page.locator("aside").getByText(source, { exact: true })).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  expect(xml).toContain(source.replace("&", "&amp;"));
});

test("hard-break rich text continues on the next page instead of crossing the A4 boundary", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const symbols = Array.from({ length: 45 }, (_, index) => `${index % 2 ? "@#$" : "$@#"}${index}`);
  const descriptionContent = [
    { type: "text", text: "Penjelasan alur pembukaan rekening dan tahapan verifikasi dokumen. ".repeat(9) },
    ...symbols.flatMap((text) => [
      { type: "hardBreak" },
      { type: "text", text },
    ]),
  ];

  await importDraft(page, {
    ...completeDraft(),
    developmentRows: [{
      id: "hard-break-development",
      item: richText("Penambahan alur pembukaan rekening giro badan pada aplikasi BDS Web Gen 2"),
      description: {
        type: "doc",
        content: [{ type: "paragraph", content: descriptionContent }],
      },
    }],
  });

  const mainPages = page.locator('aside article[data-page-kind="main"]');
  expect(await mainPages.count()).toBeGreaterThan(1);
  const pageOverflow = await mainPages
    .locator("[data-preview-page-content]")
    .evaluateAll((contents) =>
      contents.map((content) => content.scrollHeight - content.clientHeight),
    );
  expect(Math.max(...pageOverflow)).toBeLessThanOrEqual(1);
  await expect(
    page.locator("aside").getByText("Lingkup Pengembangan, Sambungan", { exact: true }).first(),
  ).toBeVisible();
});

test("uses exact continuation wording and only the floating generate button", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...denseAppendixDraft(),
    developmentRows: Array.from({ length: 8 }, (_, index) => ({
      id: `development-footer-${index}`,
      item: richText(`Pengembangan ${index + 1}`),
      description: richText(
        "Keterangan panjang untuk memastikan memo utama berlanjut ke halaman berikut dan footer sambungan ditampilkan.",
      ),
    })),
  });

  await expect(page.getByText("Bersambung ke halaman berikut", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Bersambung ke halaman berikutnya", { exact: true })).toHaveCount(0);
  await expect(page.locator("button").filter({ hasText: "Generate Docx" })).toHaveCount(1);
});

test("auto-fits development columns so Pemindahbukuan stays intact in preview and DOCX", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    developmentRows: [
      {
        id: "development-pemindahbukuan",
        item: richText("Penambahan tampilan menu Pemindahbukuan Pocket Valas"),
        description: richText("Penambahan tampilan menu Pemindahbukuan Pocket Valas."),
      },
      {
        id: "development-second",
        item: richText("Redesign VA"),
        description: richText("Penambahan menu transaksi."),
      },
    ],
  });

  const itemCell = page.locator(
    'aside td[data-preview-field-id="development-item-development-pemindahbukuan"]',
  ).first();
  const previewGeometry = await itemCell.evaluate((cell, word) => {
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    let textNode: Text | null = null;
    while (walker.nextNode()) {
      const candidate = walker.currentNode as Text;
      if (candidate.data.includes(word)) {
        textNode = candidate;
        break;
      }
    }
    if (!textNode) throw new Error(`${word} was not rendered`);
    const start = textNode.data.indexOf(word);
    const range = document.createRange();
    range.setStart(textNode, start);
    range.setEnd(textNode, start + word.length);
    const table = cell.closest("table");
    if (!table) throw new Error("Development table was not rendered");
    return {
      wordLines: range.getClientRects().length,
      cellWidth: cell.getBoundingClientRect().width,
      tableWidth: table.getBoundingClientRect().width,
    };
  }, "Pemindahbukuan");

  expect(previewGeometry.wordLines).toBe(1);
  // The whole point of the auto-fit is that the longest word survives on one
  // line, so assert the fitted share (never below the 24% base) rather than a
  // hard-coded pixel ratio of the old table width.
  const [, fittedItemPercent] = fittedDevelopmentColumnWidths(
    ["Penambahan tampilan menu Pemindahbukuan Pocket Valas", "Redesign VA"],
    true,
  );
  expect(fittedItemPercent).toBeGreaterThanOrEqual(DEVELOPMENT_COLUMN_WIDTHS[1]);
  expect(previewGeometry.cellWidth).toBeGreaterThan(
    (previewGeometry.tableWidth * fittedItemPercent) / 100 - 1,
  );

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  const developmentTable = documentTableAround(xml, ">Keterangan</w:t>");
  expect(
    [...developmentTable.matchAll(/<w:gridCol w:w="(\d+)"\/>/g)].map((match) =>
      Number(match[1]),
    ),
  ).toEqual(
    developmentColumnWidthsTwips(
      ["Penambahan tampilan menu Pemindahbukuan Pocket Valas", "Redesign VA"],
      true,
    ),
  );
});

test("labels split development and activity tables as continuations in preview and DOCX", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const longDescription =
    "Keterangan rinci untuk memastikan baris tabel menggunakan beberapa baris dan memicu pemisahan halaman secara konsisten. ";
  await importDraft(page, {
    ...completeDraft(),
    developmentRows: Array.from({ length: 10 }, (_, index) => ({
      id: `development-continuation-${index}`,
      item: richText(`Pengembangan lanjutan ${index + 1}`),
      description: richText(longDescription.repeat(4)),
    })),
    activities: Array.from({ length: 14 }, (_, index) => ({
      id: `activity-continuation-${index}`,
      activity: richText(`Aktivitas lanjutan ${index + 1} ${longDescription.repeat(2)}`),
      owner: `PIC ${index + 1}`,
      startDate: "2026-06-12",
      endDate: "2026-06-19",
    })),
  });

  await expect(
    page.locator("aside").getByText("Lingkup Pengembangan, Sambungan", { exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.locator("aside").getByText("Aktivitas Cabang dan Unit Kerja, Sambungan", { exact: true }).first(),
  ).toBeVisible();
  const developmentContinuation = page
    .locator("aside h3")
    .filter({ hasText: "Lingkup Pengembangan, Sambungan" })
    .first();
  const activityContinuation = page
    .locator("aside h3")
    .filter({ hasText: "Aktivitas Cabang dan Unit Kerja, Sambungan" })
    .first();
  await expect(developmentContinuation.locator("strong")).toHaveText("Lingkup Pengembangan");
  await expect(developmentContinuation.locator("span")).toHaveText(", Sambungan");
  await expect(activityContinuation.locator("strong")).toHaveText(
    "Aktivitas Cabang dan Unit Kerja",
  );
  await expect(activityContinuation.locator("span")).toHaveText(", Sambungan");
  for (const continuationHeading of [developmentContinuation, activityContinuation]) {
    const contentColumn = continuationHeading.locator("xpath=following-sibling::div[1]");
    await expect(contentColumn.locator(":scope > table.memo-preview-table")).toBeVisible();
    expect(await contentColumn.evaluate((element) => element.firstElementChild?.tagName)).toBe("TABLE");
  }
  await expect(
    page.locator("aside").getByText(
      "Berikut adalah fitur pengembangan pada BDS Web Gen 2 versi 4.3.0:",
      { exact: true },
    ),
  ).toHaveCount(1);
  await expect(
    page.locator("aside").getByText(
      "Berikut ini adalah aktivitas yang perlu dilakukan oleh Cabang dan Unit Kerja selama Verifikasi Pilot Implementasi BDS Web Gen 2 versi 4.3.0:",
      { exact: true },
    ),
  ).toHaveCount(1);
  const pageOverflow = await page
    .locator('aside article[data-page-kind="main"] [data-preview-page-content]')
    .evaluateAll((contents) =>
      contents.map((content) => content.scrollHeight - content.clientHeight),
    );
  expect(Math.max(...pageOverflow)).toBeLessThanOrEqual(1);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  const plainXmlText = xml.replace(/<[^>]+>/g, "");
  expect(plainXmlText).toContain("Lingkup Pengembangan, Sambungan");
  expect(plainXmlText).toContain("Aktivitas Cabang dan Unit Kerja, Sambungan");
  expect((plainXmlText.match(/Berikut adalah fitur pengembangan pada/g) ?? [])).toHaveLength(1);
  expect((plainXmlText.match(/Berikut ini adalah aktivitas yang perlu dilakukan/g) ?? [])).toHaveLength(1);
  expect((xml.match(new RegExp(`<w:tblW w:type="dxa" w:w="${MAIN_PAGE_CONTENT_WIDTH}"/>`, "g")) ?? []).length)
    .toBeGreaterThanOrEqual(2);
  expect((xml.match(new RegExp(`<w:tblInd w:type="dxa" w:w="${BODY_COLUMN_INDENT}"/>`, "g")) ?? []).length)
    .toBeGreaterThanOrEqual(2);
  expect(xml).toMatch(
    /<w:b\/>[\s\S]{0,300}<w:t[^>]*>Lingkup Pengembangan<\/w:t><\/w:r><w:r>[\s\S]{0,300}<w:t[^>]*>, Sambungan<\/w:t>/,
  );
  for (const [title, headers, bodyMarker, expectedGrid, borderRange] of [
    [
      "Lingkup Pengembangan",
      ["No.", "Pengembangan", "Keterangan"],
      "Pengembangan lanjutan",
      [
        BODY_TITLE_WIDTH,
        BODY_COLUMN_GAP,
        ...bodyTableBaseColumnWidths(DEVELOPMENT_COLUMN_WIDTHS),
        MAIN_BODY_CONTENT_WIDTH - MAIN_BODY_TABLE_WIDTH,
      ],
      [2, 5],
    ],
    [
      "Aktivitas Cabang dan Unit Kerja",
      ["No.", "Aktivitas", "PIC", "Waktu"],
      "Aktivitas lanjutan",
      [
        BODY_TITLE_WIDTH,
        BODY_COLUMN_GAP,
        ...bodyTableBaseColumnWidths(ACTIVITY_NUMBERED_COLUMN_WIDTHS),
        MAIN_BODY_CONTENT_WIDTH - MAIN_BODY_TABLE_WIDTH,
      ],
      [2, 6],
    ],
  ] as const) {
    let continuationTitleIndex = -1;
    let titleIndex = -1;
    while ((titleIndex = xml.indexOf(`>${title}</w:t>`, titleIndex + 1)) >= 0) {
      if (xml.slice(titleIndex, titleIndex + 600).includes(", Sambungan</w:t>")) {
        continuationTitleIndex = titleIndex;
        break;
      }
    }

    expect(continuationTitleIndex).toBeGreaterThan(-1);
    const tableStart = xml.lastIndexOf("<w:tbl>", continuationTitleIndex);
    const tableEnd = xml.indexOf("</w:tbl>", continuationTitleIndex) + "</w:tbl>".length;
    const continuationTable = xml.slice(tableStart, tableEnd);
    expect(continuationTable.match(/<w:tbl(?=[\s>])/g) ?? []).toHaveLength(1);
    expect(continuationTable).toContain(bodyMarker);
    expect(continuationTable).toContain(
      `<w:tblW w:type="dxa" w:w="${MAIN_PAGE_CONTENT_WIDTH}"/>`,
    );
    expect(continuationTable).not.toContain("<w:tblInd");
    expect(continuationTable).not.toContain("<w:tblpPr");
    expect(
      [...continuationTable.matchAll(/<w:gridCol w:w="(\d+)"\/>/g)].map((match) =>
        Number(match[1]),
      ),
    ).toEqual(expectedGrid);

    const { rows: physicalRows } = parsePhysicalBorderTable(continuationTable);
    const [borderColumnStart, borderColumnEnd] = borderRange;
    const layoutCells = physicalRows
      .flat()
      .filter((cell) => cell.end <= borderColumnStart || cell.start >= borderColumnEnd);
    expect(layoutCells.length).toBeGreaterThan(0);
    for (const cell of layoutCells) expect(cell.edges.size).toBe(0);
    expect(
      physicalRows
        .flat()
        .filter((cell) => cell.start < borderColumnEnd && cell.end > borderColumnStart)
        .some((cell) => cell.edges.size > 0),
    ).toBe(true);

    const titleRowStart = xml.lastIndexOf("<w:tr", continuationTitleIndex);
    const titleRowEnd = xml.indexOf("</w:tr>", continuationTitleIndex) + "</w:tr>".length;
    const titleRow = xml.slice(titleRowStart, titleRowEnd);
    expect(titleRow).toContain("<w:tblHeader/>");
    expect(titleRow).toContain(", Sambungan</w:t>");
    expect(titleRow).toContain('<w:vMerge w:val="restart"/>');
    expect(titleRow).not.toContain("<w:trHeight");
    expect(continuationTable).toContain('<w:vMerge w:val="continue"/>');
    for (const header of headers) {
      expect(titleRow).toContain(`>${header}</w:t>`);
    }
  }
});

test("repeats development scope when a long description splits to continuation pages", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    developmentRows: [{
      id: "development-split-repeat",
      item: richText("Pengembangan Split Repeat"),
      description: richText(
        "Keterangan sangat panjang yang memaksa satu baris lingkup pengembangan terpecah ke halaman berikutnya. ".repeat(90),
      ),
    }],
  });

  const continuationSection = page
    .locator("aside h3")
    .filter({ hasText: "Lingkup Pengembangan, Sambungan" })
    .first()
    .locator("xpath=ancestor::section[1]");

  await expect(continuationSection.getByText("Pengembangan Split Repeat", { exact: true }).first()).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  const plainXmlText = xml.replace(/<[^>]+>/g, "");
  expect((plainXmlText.match(/Pengembangan Split Repeat/g) ?? []).length).toBeGreaterThanOrEqual(2);
});

test("does not duplicate development scope inside the same continued table", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    developmentRows: [{
      id: "development-no-same-page-duplicate",
      item: richText("Pengembangan Tidak Dobel"),
      description: richTextWithHardBreaks(
        Array.from({ length: 34 }, (_, index) => `Keterangan baris ${index + 1}`),
      ),
    }],
  });

  const firstDevelopmentSection = page
    .locator("aside h3")
    .filter({ hasText: "Lingkup Pengembangan" })
    .first()
    .locator("xpath=ancestor::section[1]");

  await expect(
    firstDevelopmentSection.getByText("Pengembangan Tidak Dobel", { exact: true }),
  ).toHaveCount(1);
});

test("keeps a split development description in one Keterangan cell on the same page", async ({ page }) => {
  const bullets = Array.from(
    { length: 12 },
    (_, index) => `Penyesuaian tampilan dan validasi data nasabah bagian ${index + 1} agar sesuai ketentuan`,
  );
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    developmentRows: [{
      id: "development-one-cell",
      item: richText("Pengembangan Satu Sel"),
      description: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Perubahan pada modul berikut:" }] },
          { type: "paragraph", content: [] },
          ...richList("bulletList", bullets).content,
          { type: "paragraph", content: [] },
        ],
      },
    }],
  });

  const firstDevelopmentTable = page
    .locator("aside h3")
    .filter({ hasText: "Lingkup Pengembangan" })
    .first()
    .locator("xpath=ancestor::section[1]")
    .locator("table.memo-preview-table");
  await expect(firstDevelopmentTable.locator("tbody tr")).toHaveCount(1);
  const descriptionCell = firstDevelopmentTable.locator("tbody td").last();
  await expect(descriptionCell).toContainText("Perubahan pada modul berikut:");
  await expect(descriptionCell).toContainText("bagian 2 agar");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  const firstCell = (xml.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) ?? [])
    .find((cell) => cell.includes("Perubahan pada modul berikut:"));
  expect(firstCell).toContain("bagian 2 agar");
});

test("keeps a split activity in one Aktivitas cell on the same page", async ({ page }) => {
  const steps = Array.from(
    { length: 12 },
    (_, index) => `Cabang memastikan langkah operasional nomor ${index + 1} berjalan sesuai prosedur`,
  );
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    activities: [{
      id: "activity-one-cell",
      startDate: "2026-05-07",
      endDate: "2026-05-21",
      owner: "Tim APV",
      activity: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Aktivitas cabang berikut:" }] },
          ...richList("bulletList", steps).content,
        ],
      },
    }],
  });

  // The last two pieces of the split row land on the continuation page together.
  const continuedActivityTable = page
    .locator("aside h3")
    .filter({ hasText: "Aktivitas Cabang dan Unit Kerja, Sambungan" })
    .first()
    .locator("xpath=ancestor::section[1]")
    .locator("table.memo-preview-table");
  await expect(continuedActivityTable.locator("tbody tr")).toHaveCount(1);
  await expect(continuedActivityTable.locator("tbody td").first()).toContainText("nomor 12 berjalan");
});

test("appendix rows with import-style bullet lists stay inside preview pages", async ({ page }) => {
  const base = completeDraft();
  const scenarioBase = base.appendixScenarios[0];
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...base,
    appendixScenarios: [{
      ...scenarioBase,
      id: "appendix-import-list-overflow",
      scenario: richText("Verifikasi tampilan field setelah import XLSX"),
      expectedResult: richList(
        "bulletList",
        Array.from({ length: 42 }, (_, index) => `Field hasil import ${index + 1}`),
      ),
      pic: "PIC Import",
    }],
  });

  const pageOverflow = await page
    .locator('aside article[data-page-kind="appendix"] [data-preview-page-content]')
    .evaluateAll((contents) =>
      contents.map((content) => content.scrollHeight - content.clientHeight),
  );
  expect(Math.max(...pageOverflow)).toBeLessThanOrEqual(1);
});

test("appendix split rows repeat activity on continuation pages and stay merged per page", async ({ page }) => {
  const base = completeDraft();
  const scenarioBase = base.appendixScenarios[0];
  const repeatedActivity = "Aktivitas Split Repeat";
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...base,
    appendixScenarios: [{
      ...scenarioBase,
      id: "appendix-split-repeat",
      scenario: richText(repeatedActivity),
      expectedResult: richList(
        "bulletList",
        Array.from({ length: 88 }, (_, index) => `Field hasil sambungan ${index + 1}`),
      ),
      pic: "PIC Split",
    }],
  });

  const appendixPages = page.locator('aside article[data-page-kind="appendix"]');
  expect(await appendixPages.count()).toBeGreaterThan(1);

  const pageTexts = await appendixPages.allTextContents();
  const activityCount = pageTexts.join("\n").match(new RegExp(repeatedActivity, "g"))?.length ?? 0;
  expect(activityCount).toBeGreaterThanOrEqual(2);
  for (const text of pageTexts) {
    expect(text.match(new RegExp(repeatedActivity, "g"))?.length ?? 0).toBeLessThanOrEqual(1);
  }
  await expect(
    appendixPages.first().locator("td[rowspan]").filter({ hasText: "1." }).first(),
  ).toBeVisible();
  await expect(
    appendixPages.first().locator("td[rowspan]").filter({ hasText: "Field hasil sambungan" }).first(),
  ).toBeVisible();

  const pageOverflow = await appendixPages
    .locator("[data-preview-page-content]")
    .evaluateAll((contents) =>
      contents.map((content) => content.scrollHeight - content.clientHeight),
    );
  expect(Math.max(...pageOverflow)).toBeLessThanOrEqual(1);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  const plainXmlText = xml.replace(/<[^>]+>/g, "");
  expect((plainXmlText.match(new RegExp(repeatedActivity, "g")) ?? []).length).toBeGreaterThanOrEqual(2);
});

test("DOCX validation expands a collapsed mandatory appendix field before focusing it", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    appendixScenarios: [{
      ...completeDraft().appendixScenarios[0],
      pic: "",
    }],
  });

  const panel = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Lampiran Skenario" }) })
    .first();
  await panel.getByRole("button", { name: "Collapse All" }).click();
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();

  await expect(panel.locator("details[open]")).toHaveCount(3);
  await expect(page.locator('[data-field-id="scenario-pic-scenario-test"]')).toHaveClass(/field-jump-highlight/);
  await expect(page.locator('[data-field-id="scenario-pic-scenario-test"] textarea')).toBeFocused();
});

test("omits empty appendix pages from generated DOCX", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    appendixScenarios: [],
  });

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const download = await downloadPromise;
  const xml = await documentXmlFrom(download);

  expect(xml).not.toContain("Lampiran - Skenario");
});

test("blocks DOCX export when mandatory fields are empty", async ({ page }) => {
  await page.goto("http://localhost:3002");

  const downloadPromise = page.waitForEvent("download", { timeout: 1000 }).catch(() => null);
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();

  await expect(page.getByText("Generate Docx ditahan")).toBeVisible();
  await expect(page.locator('[data-field-id="projectName"]')).toHaveClass(/field-jump-highlight/);
  expect(await downloadPromise).toBeNull();
});

test("tembusan shows mandatory markers", async ({ page }) => {
  await page.goto("http://localhost:3002");

  const ccPanel = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Tembusan" }) })
    .first();

  await expect(ccPanel).toContainText("Jabatan / Unit *");
  await expect(ccPanel).not.toContainText("Sapaan *");
  const salutation = ccPanel.getByLabel("Sapaan");
  const placeholder = salutation.locator('option[value=""]');
  await expect(placeholder).not.toHaveAttribute("disabled", "");
  await expect(placeholder).not.toHaveAttribute("hidden", "");
  await expect(salutation).toHaveClass(/text-slate-400/);

  await salutation.selectOption("Bapak");
  await expect(salutation).toHaveClass(/text-slate-900/);
  await salutation.selectOption("");
  await expect(salutation).toHaveValue("");
  await expect(salutation).toHaveClass(/text-slate-400/);
});

test("all salutation fields start with the Sapaan placeholder", async ({ page }) => {
  await page.goto("http://localhost:3002");

  const recipientPanels = [
    page.locator("section").filter({ has: page.getByRole("heading", { name: "Kepada" }) }).first(),
    page.locator("section").filter({ has: page.getByRole("heading", { name: "Tembusan" }) }).first(),
  ];

  for (const panel of recipientPanels) {
    const salutation = panel.getByLabel("Sapaan");
    await expect(salutation).toHaveValue("");
    await expect(salutation).toHaveClass(/text-slate-400/);
    expect(
      await salutation.evaluate((element) => getComputedStyle(element).color),
    ).toBe("rgb(148, 163, 184)");
    const placeholder = salutation.locator('option[value=""]');
    await expect(placeholder).toHaveText("Sapaan");
    await expect(placeholder).not.toHaveAttribute("disabled", "");
    await expect(placeholder).not.toHaveAttribute("hidden", "");
    expect(
      await salutation.evaluate((element) =>
        (element as HTMLSelectElement).selectedOptions[0]?.textContent,
      ),
    ).toBe("Sapaan");
    await expect(salutation.locator('option[value="Yth."]')).toHaveCount(0);
    await expect(salutation.locator("option")).toHaveText([
      "Sapaan",
      "Bapak",
      "Ibu",
      "Tim",
    ]);
    await salutation.selectOption("Ibu");
    await expect(salutation).toHaveValue("Ibu");
    await salutation.selectOption("");
    await expect(salutation).toHaveValue("");
  }
});

test("tembusan can be generated without a salutation", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    ccRecipients: [{
      id: "cc-without-salutation",
      gender: "",
      name: "Verry Iskandar",
      position: "Kepala KCU Pluit",
    }],
  });

  const ccAttention = page.locator("aside p").filter({ hasText: "Verry Iskandar" }).first();
  await expect(ccAttention).toHaveText("U.p. Yth. Verry Iskandar");
  expect(await ccAttention.textContent()).toBe("U.p. Yth. Verry Iskandar");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  expect(xml).toContain("U.p. Yth. Verry Iskandar");
});

test("kepada can be generated without a salutation", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    recipients: [{
      ...completeDraft().recipients[0],
      gender: "",
    }],
  });

  const recipientPanel = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Kepada" }) })
    .first();
  await expect(recipientPanel).not.toContainText("Sapaan *");
  await expect(recipientPanel.getByLabel("Sapaan")).toHaveValue("");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  expect(xml).toContain("U.p. Yth. Agustina");
});

test("closing wording stays directly after PIC and only later blocks continue", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    metadata: {
      ...completeDraft().metadata,
      accessLinkEnabled: false,
      accessLink: "",
    },
    developmentRows: [],
    activities: [],
    attachmentsEnabled: false,
    attachments: "",
    ccRecipients: Array.from({ length: 20 }, (_, index) => ({
      id: `cc-closing-${index}`,
      gender: "",
      name: `Penerima ${index + 1}`,
      position: `Unit Kerja ${index + 1}`,
    })),
  });

  const mainPages = page.locator('aside article[data-page-kind="main"]');
  const contactPage = mainPages.filter({
    has: page.getByRole("heading", { name: "PIC yang Dapat Dihubungi", exact: true }),
  });
  await expect(contactPage).toHaveCount(1);
  await expect(
    contactPage.getByText(
      "Demikian informasi ini kami sampaikan, atas perhatian Bapak/Ibu kami ucapkan terima kasih.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(contactPage.getByText("SIGNER - Jabatan", { exact: true })).toBeVisible();

  const pageOverflow = await mainPages
    .locator("[data-preview-page-content]")
    .evaluateAll((contents) =>
      contents.map((content) => content.scrollHeight - content.clientHeight),
    );
  expect(Math.max(...pageOverflow)).toBeLessThanOrEqual(1);

  const ccContinuationPage = mainPages.filter({
    has: page.getByText("Unit Kerja 1", { exact: true }),
  });
  await expect(ccContinuationPage).toHaveCount(1);
  const ccContinuationRule = ccContinuationPage.locator("div.h-px");
  await expect(ccContinuationRule).toHaveCount(1);
  const ccContinuationRuleBox = await ccContinuationRule.boundingBox();
  const ccTitleBox = await ccContinuationPage
    .getByText("Tembusan:", { exact: true })
    .boundingBox();
  expect(ccContinuationRuleBox).toBeTruthy();
  expect(ccTitleBox).toBeTruthy();
  expect((ccTitleBox?.y ?? 0) - ((ccContinuationRuleBox?.y ?? 0) + (ccContinuationRuleBox?.height ?? 0)))
    .toBeLessThanOrEqual(40);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  const contactIndex = xml.indexOf("PIC yang Dapat Dihubungi");
  const closingIndex = xml.indexOf("Demikian informasi ini kami sampaikan");
  const ccRecipient16Index = xml.indexOf("Unit Kerja 16");
  const ccRecipient17Index = xml.indexOf("Unit Kerja 17");
  expect(contactIndex).toBeGreaterThan(-1);
  expect(closingIndex).toBeGreaterThan(contactIndex);
  expect(xml.slice(contactIndex, closingIndex)).not.toContain("<w:pageBreakBefore/>");
  expect(ccRecipient16Index).toBeGreaterThan(closingIndex);
  expect(ccRecipient17Index).toBeGreaterThan(ccRecipient16Index);
  expect(xml.slice(ccRecipient16Index, ccRecipient17Index)).toContain("<w:pageBreakBefore/>");
  expect(xml.slice(ccRecipient16Index, ccRecipient17Index)).toContain("Perihal:");
  expect(xml.slice(ccRecipient16Index, ccRecipient17Index)).toContain("Sambungan");
  const continuationCcContext = xml.slice(
    xml.lastIndexOf("Perihal:  </w:t>", ccRecipient17Index),
    ccRecipient17Index,
  );
  expect(continuationCcContext).not.toContain('w:before="260"');
  expect(continuationCcContext).not.toContain('w:before="120"');
});

test("closing blocks use one-line spacing and continuation content starts compactly", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    metadata: {
      ...completeDraft().metadata,
      accessLinkEnabled: false,
      accessLink: "",
    },
    developmentRows: Array.from({ length: 12 }, (_, index) => ({
      id: `spacing-development-${index}`,
      item: richText(`Pengembangan ${index + 1}`),
      description: richText("Keterangan untuk mengisi halaman pertama memo."),
    })),
    activities: [],
    attachmentsEnabled: false,
    attachments: "",
  });

  const mainPages = page.locator('aside article[data-page-kind="main"]');
  const contactPage = mainPages.filter({
    has: page.getByRole("heading", { name: "PIC yang Dapat Dihubungi", exact: true }),
  });
  await expect(contactPage).toHaveCount(1);
  const schedulePage = mainPages.filter({
    has: page.getByRole("heading", { name: "Jadwal Verifikasi Pilot Implementasi", exact: true }),
  });
  await expect(schedulePage).toHaveCount(1);
  await expect(
    schedulePage.getByRole("heading", {
      name: "Perihal: Verifikasi Pilot Implementasi BDS Web Gen 2 versi 4.3.0, Sambungan",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    schedulePage.getByRole("heading", {
      name: "PIC yang Dapat Dihubungi",
      exact: true,
    }),
  ).toBeVisible();
  await expect(schedulePage.getByText("abc/uat-a", { exact: true })).toBeVisible();

  const continuationRule = schedulePage.locator("div.h-px");
  await expect(continuationRule).toHaveCount(1);
  const continuationRuleBox = await continuationRule.boundingBox();
  const scheduleTitleBox = await schedulePage
    .getByRole("heading", { name: "Jadwal Verifikasi Pilot Implementasi", exact: true })
    .boundingBox();
  expect(continuationRuleBox).toBeTruthy();
  expect(scheduleTitleBox).toBeTruthy();
  expect(
    (scheduleTitleBox?.y ?? 0) -
      ((continuationRuleBox?.y ?? 0) + (continuationRuleBox?.height ?? 0)),
  ).toBeLessThanOrEqual(32);

  const contactBox = await contactPage
    .getByText("Nama PIC – pic@example.com", { exact: true })
    .boundingBox();
  const closingBox = await contactPage
    .getByText(
      "Demikian informasi ini kami sampaikan, atas perhatian Bapak/Ibu kami ucapkan terima kasih.",
      { exact: true },
    )
    .boundingBox();
  const signerBox = await contactPage
    .getByText("SIGNER - Jabatan", { exact: true })
    .boundingBox();
  const ccTitleBox = await contactPage
    .getByText("Tembusan:", { exact: true })
    .boundingBox();
  const ccAttentionBox = await contactPage
    .getByText("U.p. Yth. Bapak Verry Iskandar", { exact: true })
    .boundingBox();
  const initialsBox = await contactPage
    .getByText("abc/uat-a", { exact: true })
    .boundingBox();

  const gaps = [
    (closingBox?.y ?? 0) - ((contactBox?.y ?? 0) + (contactBox?.height ?? 0)),
    (signerBox?.y ?? 0) - ((closingBox?.y ?? 0) + (closingBox?.height ?? 0)),
    (ccTitleBox?.y ?? 0) - ((signerBox?.y ?? 0) + (signerBox?.height ?? 0)),
    (initialsBox?.y ?? 0) -
      ((ccAttentionBox?.y ?? 0) + (ccAttentionBox?.height ?? 0)),
  ];
  for (const gap of gaps) {
    expect(gap).toBeGreaterThanOrEqual(10);
    expect(gap).toBeLessThanOrEqual(22);
  }

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  const scheduleIndex = xml.indexOf("Jadwal Verifikasi Pilot Implementasi");
  const scheduleContinuationIndex = xml.lastIndexOf("Perihal:  </w:t>", scheduleIndex);
  const scheduleContext = xml.slice(scheduleContinuationIndex, scheduleIndex);
  expect(scheduleContinuationIndex).toBeGreaterThan(-1);
  expect(scheduleContext).toContain('w:before="240"');
  expect(scheduleContext).not.toContain('w:before="120"');

  const contactIndex = xml.indexOf("PIC yang Dapat Dihubungi", scheduleIndex);
  expect(contactIndex).toBeGreaterThan(scheduleIndex);
  expect(xml.slice(scheduleIndex, contactIndex)).not.toContain("<w:pageBreakBefore/>");

  const closingIndex = xml.indexOf("Demikian informasi ini kami sampaikan");
  const closingContext = xml.slice(Math.max(0, closingIndex - 500), closingIndex + 150);
  expect(closingContext).toContain('w:before="220"');
  expect(closingContext).toContain('w:after="220"');

  const ccIndex = xml.indexOf("Tembusan:", closingIndex);
  const ccContext = xml.slice(Math.max(0, ccIndex - 300), ccIndex + 100);
  expect(ccContext).toContain('w:before="220"');

  const initialsIndex = xml.indexOf("abc/uat-a", ccIndex);
  const initialsContext = xml.slice(Math.max(0, initialsIndex - 300), initialsIndex + 100);
  expect(initialsContext).toContain('w:before="220"');
});

test("consecutive duplicate table values keep each column default alignment", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const duplicateItem = richText("Nilai pengembangan sama");
  const duplicateDescription = richText("Keterangan sama");
  const duplicateActivity = richText("Aktivitas sama");
  const duplicateScenario = richText("Skenario sama");
  const duplicateResult = richText("Hasil sama");
  await importDraft(page, {
    ...completeDraft(),
    developmentRows: [
      { id: "development-merge-1", item: duplicateItem, description: duplicateDescription },
      { id: "development-merge-2", item: duplicateItem, description: duplicateDescription },
    ],
    activities: [
      {
        id: "activity-merge-1",
        startDate: "2026-05-01",
        endDate: "2026-05-01",
        owner: "CTSA",
        activity: duplicateActivity,
      },
      {
        id: "activity-merge-2",
        startDate: "2026-05-01",
        endDate: "2026-05-01",
        owner: "CTSA",
        activity: duplicateActivity,
      },
    ],
    appendixScenarios: [
      {
        ...completeDraft().appendixScenarios[0],
        id: "scenario-merge-1",
        scenario: duplicateScenario,
        expectedResult: duplicateResult,
        pic: "CTSA",
      },
      {
        ...completeDraft().appendixScenarios[0],
        id: "scenario-merge-2",
        scenario: duplicateScenario,
        expectedResult: duplicateResult,
        pic: "CTSA",
        section: "",
      },
    ],
  });

  const mergedCells = page.locator('aside td[rowspan="2"]');
  await expect(mergedCells).toHaveCount(8);
  for (const text of [
    "Nilai pengembangan sama",
    "Keterangan sama",
    "Aktivitas sama",
    "Skenario sama",
    "Hasil sama",
  ]) {
    const cell = page.locator('aside td[rowspan="2"]').filter({ hasText: text });
    await expect(cell).toHaveCount(1);
    await expect(cell).not.toHaveClass(/text-center/);
    await expect(cell).toHaveClass(text === "Nilai pengembangan sama" ? /align-top/ : /align-middle/);
  }

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  expect((xml.match(/<w:vMerge w:val="restart"\/>/g) ?? []).length).toBeGreaterThanOrEqual(8);
  expect((xml.match(/<w:vMerge w:val="continue"\/>/g) ?? []).length).toBeGreaterThanOrEqual(8);
  for (const marker of [">Keterangan</w:t>", ">Waktu</w:t>"]) {
    expectStableTableLevelGrid(documentTableAround(xml, marker));
  }
  expectAppendixTableLevelGrid(documentTableAround(xml, ">Hasil/Keterangan</w:t>"));
  expect(xml).not.toContain('w:val="single" w:color="FFFFFF"');
  expect(xml).toContain('w:color="000000"');
  for (const text of [
    "Nilai pengembangan sama",
    "Keterangan sama",
    "Aktivitas sama",
    "Skenario sama",
    "Hasil sama",
  ]) {
    const textIndex = xml.indexOf(text);
    const cellStart = xml.lastIndexOf("<w:tc>", textIndex);
    const cellEnd = xml.indexOf("</w:tc>", textIndex);
    const cellXml = xml.slice(cellStart, cellEnd);
    expect(cellXml).not.toMatch(/<w:shd\b[^>]*w:fill="FFFFFF"/);
    const paragraphStart = xml.lastIndexOf("<w:p>", textIndex);
    const paragraphEnd = xml.indexOf("</w:p>", textIndex);
    const paragraphXml = xml.slice(paragraphStart, paragraphEnd);
    expect(paragraphXml).not.toContain('<w:jc w:val="center"/>');
  }
});

test("memo and appendix preview use the exact generated A4 paper size without changing validation", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const portrait = await page.locator('aside article[data-page-kind="main"]').first().boundingBox();
  const landscape = await page.locator('aside article[data-page-kind="appendix"]').first().boundingBox();
  const validation = await page.locator('aside article[data-page-kind="validation"]').boundingBox();
  expect(portrait).toBeTruthy();
  expect(landscape).toBeTruthy();
  expect(validation).toBeTruthy();
  expect(portrait?.width).toBeCloseTo((210 / 25.4) * 96, 1);
  expect(portrait?.height).toBeCloseTo((297 / 25.4) * 96, 1);
  expect(landscape?.width).toBeCloseTo((297 / 25.4) * 96, 1);
  expect(landscape?.height).toBeCloseTo((210 / 25.4) * 96, 1);
  expect(validation?.width).toBe(794);
  expect(validation?.height).toBe(1123);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  expect(xml).toContain('<w:pgSz w:w="11906" w:h="16838" w:orient="portrait"/>');
  expect(xml).toContain('<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>');
  expect(xml).toContain(
    '<w:pgMar w:top="960" w:right="1200" w:bottom="960" w:left="1440" w:header="840" w:footer="480" w:gutter="0"/>',
  );
});

test("DOCX data tables stay inside the A4 content grid using direct indented grids", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  const titleIndex = xml.indexOf(">Lingkup Pengembangan</w:t>");
  const headerIndex = xml.indexOf(">Pengembangan</w:t>", titleIndex + 1);
  const tableStart = xml.lastIndexOf("<w:tbl>", headerIndex);
  const tableEnd = xml.indexOf("</w:tbl>", headerIndex) + "</w:tbl>".length;
  const developmentTable = xml.slice(tableStart, tableEnd);

  expect(developmentTable).toBeTruthy();
  expect(developmentTable).toContain(
    `<w:tblW w:type="dxa" w:w="${MAIN_BODY_TABLE_WIDTH}"/>`,
  );
  expect(developmentTable).toContain(
    `<w:tblInd w:type="dxa" w:w="${BODY_COLUMN_INDENT}"/>`,
  );
  expect((developmentTable?.match(/<w:gridCol /g) ?? []).length).toBe(3);
  // A single development row renders unnumbered, then the validation splice
  // restores the shared leading number column in front of it.
  const [singleItemWidth, singleDescriptionWidth] =
    bodyTableBaseColumnWidths(DEVELOPMENT_SINGLE_COLUMN_WIDTHS);
  const [numberWidth] = bodyTableBaseColumnWidths(DEVELOPMENT_COLUMN_WIDTHS);
  const developmentGrid = [
    ...developmentTable.matchAll(/<w:gridCol w:w="(\d+)"\/>/g),
  ].map((match) => Number(match[1]));
  expect(developmentGrid).toEqual([
    numberWidth,
    singleItemWidth - numberWidth,
    singleDescriptionWidth,
  ]);
  expect(developmentGrid.reduce((sum, width) => sum + width, 0)).toBe(
    MAIN_BODY_TABLE_WIDTH,
  );
  expect(developmentTable.match(/<w:gridSpan w:val="2"\/>/g) ?? []).toHaveLength(2);

  const appendixTable = documentTableAround(xml, ">Hasil/Keterangan</w:t>");
  expect(appendixTable).toMatch(/<w:tblW w:type="dxa" w:w="15315"\/>/);
  expect((appendixTable.match(/<w:gridCol /g) ?? []).length).toBe(4);
});

test("memo heading adds one full line after the header and keeps its labels left-aligned", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const mainPage = page.locator('aside article[data-page-kind="main"]').first();
  const releaseDate = await mainPage.locator("header span").last().boundingBox();
  const recipientLabel = await mainPage.getByText("Kepada", { exact: true }).boundingBox();
  expect(recipientLabel?.x).toBeCloseTo(releaseDate?.x ?? 0, 0);
  expect((recipientLabel?.y ?? 0) - ((releaseDate?.y ?? 0) + (releaseDate?.height ?? 0))).toBeGreaterThanOrEqual(30);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  const headingTable = documentTableAround(xml, ">Kepada</w:t>");
  const headingTableStart = xml.indexOf(headingTable);
  const spacerStart = xml.lastIndexOf("<w:p>", headingTableStart);
  const spacer = xml.slice(spacerStart, headingTableStart);
  expect(spacer).toContain('w:before="396"');

  const cells = headingTable.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) ?? [];
  expect(cells).toHaveLength(12);
  for (const cell of cells) {
    const margins = cell.match(/<w:tcMar\b[\s\S]*?<\/w:tcMar>/)?.[0] ?? "";
    expect(margins).toBeTruthy();
    expect(margins.match(/w:w="0"/g) ?? []).toHaveLength(4);
  }
});

test("letterhead values and every section below share one left column in preview and DOCX", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  // Column offsets are relative to the page content box, measured over every
  // rendered main page so pagination cannot hide a drifting block.
  const previewColumns = await page
    .locator('aside article[data-page-kind="main"] [data-preview-page-content]')
    .evaluateAll((contents) => {
      const sharedContentLeft = contents[0].getBoundingClientRect().left;
      const offset = (element: Element) =>
        Math.round((element.getBoundingClientRect().left - sharedContentLeft) * 100) / 100;
      const collect = (selector: string) =>
        contents.flatMap((content) => [...content.querySelectorAll(selector)].map(offset));
      const perihal = contents.flatMap((content) =>
        [...content.querySelectorAll('span[data-preview-field-id="projectName"]')].map(offset),
      );
      return {
        polValues: contents.flatMap((content) =>
          [...content.querySelectorAll('span[data-preview-field-id="bureau"]')]
            .filter((element) => element.textContent?.trim().startsWith("POL "))
            .map(offset),
        ),
        internalText: contents.flatMap((content) =>
          [...content.querySelectorAll("span")]
            .filter((element) => element.textContent?.trim() === "INTERNAL BCA")
            .map(offset),
        ),
        perihal,
        sectionBodies: collect("section h3 + div"),
        tables: collect("table.memo-preview-table"),
        closing: collect("[data-preview-closing]"),
        signers: collect("[data-preview-signers]"),
        ccClosings: collect("[data-preview-closing], [data-preview-signers]"),
      };
    });

  // The letter-head value column is the single shared content column.
  const headValueColumn = 122;
  expect(previewColumns.polValues).toHaveLength(1);
  expect(previewColumns.polValues[0]).toBe(headValueColumn);
  expect(previewColumns.internalText).toHaveLength(1);
  expect(previewColumns.perihal).toHaveLength(1);
  expect(previewColumns.internalText[0]).toBe(headValueColumn);
  expect(previewColumns.perihal[0]).toBe(headValueColumn);
  expect(previewColumns.sectionBodies.length).toBeGreaterThanOrEqual(4);
  expect(previewColumns.tables.length).toBeGreaterThanOrEqual(1);
  expect(new Set(previewColumns.sectionBodies)).toEqual(new Set([headValueColumn]));
  expect(new Set(previewColumns.tables)).toEqual(new Set([headValueColumn]));
  expect(new Set(previewColumns.ccClosings)).toEqual(new Set([headValueColumn]));
  // 1830 twips = 122px at the 15-twip CSS pixel used across the memo geometry.
  expect(BODY_COLUMN_INDENT).toBe(1830);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  const gridOf = (table: string) =>
    [...table.matchAll(/<w:gridCol w:w="(\d+)"\/>/g)].map((match) => Number(match[1]));

  const headingGrid = gridOf(documentTableAround(xml, ">Kepada</w:t>"));
  expect(headingGrid[0] + headingGrid[1]).toBe(BODY_COLUMN_INDENT);
  expect(headingGrid[0] + headingGrid[1] + headingGrid[2]).toBe(MAIN_PAGE_CONTENT_WIDTH);

  for (const marker of [
    ">Pengantar</w:t>",
    ">Lingkup Pengembangan</w:t>",
    ">Jadwal Verifikasi Pilot Implementasi</w:t>",
    ">Aktivitas Cabang dan Unit Kerja</w:t>",
  ]) {
    const wrapperGrid = gridOf(documentTableAround(xml, marker));
    expect(wrapperGrid[0] + wrapperGrid[1]).toBe(BODY_COLUMN_INDENT);
  }

  for (const marker of [">Keterangan</w:t>", ">Waktu</w:t>"]) {
    const dataTable = documentTableAround(xml, marker);
    expect(dataTable).toContain(`<w:tblInd w:type="dxa" w:w="${BODY_COLUMN_INDENT}"/>`);
    const dataGrid = gridOf(dataTable);
    expect(dataGrid.reduce((sum, width) => sum + width, 0)).toBe(MAIN_BODY_TABLE_WIDTH);
  }
});

test("DOCX data tables use one non-overlapping one-point border source", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  const tableBorders = [...xml.matchAll(/<w:(?:tcBorders|tblBorders)\b[\s\S]*?<\/w:(?:tcBorders|tblBorders)>/g)]
    .map((match) => match[0])
    .join("");
  expect(tableBorders).not.toContain('w:themeColor="accent6"');
  for (const marker of [">Keterangan</w:t>", ">Waktu</w:t>"]) {
    expectStableTableLevelGrid(documentTableAround(xml, marker));
  }
  const appendixTable = documentTableAround(xml, ">Hasil/Keterangan</w:t>");
  expectAppendixTableLevelGrid(appendixTable);
  expect(appendixTable).toMatch(/<w:trPr>[\s\S]*?<w:tblHeader\/>[\s\S]*?<\/w:trPr>/);
});

test("DOCX keeps development and activity tables directly after their borderless preview wrapper", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);

  for (const [title, header] of [
    ["Lingkup Pengembangan", "Pengembangan"],
    ["Aktivitas Cabang dan Unit Kerja", "Aktivitas"],
  ]) {
    const titleIndex = xml.indexOf(`>${title}</w:t>`);
    const headerIndex = xml.indexOf(`>${header}</w:t>`, titleIndex + title.length);
    const sectionTableStart = xml.lastIndexOf("<w:tbl>", titleIndex);
    const sectionTableEnd = xml.indexOf("</w:tbl>", titleIndex) + "</w:tbl>".length;
    const targetTableStart = xml.lastIndexOf("<w:tbl>", headerIndex);
    const previewWrapper = xml.slice(sectionTableStart, sectionTableEnd);
    const previewWrapperProperties = previewWrapper.slice(
      0,
      previewWrapper.indexOf("</w:tblPr>") + "</w:tblPr>".length,
    );
    expect(titleIndex).toBeGreaterThan(-1);
    expect(headerIndex).toBeGreaterThan(sectionTableEnd);
    expect(targetTableStart).toBeGreaterThanOrEqual(sectionTableEnd);
    expect(previewWrapper).not.toContain(`>${header}</w:t>`);
    expect(previewWrapperProperties).not.toMatch(/w:val="single"/);
    expect((previewWrapperProperties.match(/w:val="nil"/g) ?? []).length).toBe(6);
  }
});

test("DOCX keeps safe preview spacing before data tables and access links", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);

  for (const text of [
    "Berikut adalah fitur pengembangan pada",
    "Berikut ini adalah aktivitas yang perlu dilakukan",
  ]) {
    const textIndex = xml.indexOf(text);
    const paragraphStart = xml.lastIndexOf("<w:p>", textIndex);
    const paragraphEnd = xml.indexOf("</w:p>", textIndex);
    expect(xml.slice(paragraphStart, paragraphEnd)).toContain('w:after="120"');
  }

  const accessIntroIndex = xml.indexOf("dapat diakses melalui link berikut:");
  const accessUrlIndex = xml.indexOf("https://bdswebg2-pilot", accessIntroIndex);
  expect(xml.lastIndexOf("<w:p>", accessUrlIndex)).toBe(
    xml.lastIndexOf("<w:p>", accessIntroIndex),
  );
});

test("DOCX continuation and section rules share the same A4 content boundary", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    developmentRows: Array.from({ length: 9 }, (_, index) => ({
      id: `rule-development-${index}`,
      item: richText(`Pengembangan ${index + 1}`),
      description: richText(
        "Keterangan panjang untuk membuat halaman memo berlanjut dan menampilkan garis sambungan.",
      ),
    })),
  });

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  const tables = documentTables(xml);
  const continuationRule = tables.find((table) =>
    table.includes("Bersambung ke halaman berikut"),
  );
  const accessSection = tables.find((table) =>
    table.includes(`Akses Link ${completeDraft().metadata.memoType}`),
  ) ?? tables.find((table) => table.includes("Akses Link"));

  expect(continuationRule).toBeTruthy();
  expect(continuationRule).toContain(
    `<w:tblW w:type="dxa" w:w="${MAIN_BODY_CONTENT_WIDTH}"/>`,
  );
  expect(continuationRule).toContain(
    `<w:tblInd w:type="dxa" w:w="${BODY_COLUMN_INDENT}"/>`,
  );
  expect(accessSection).toBeTruthy();
  expect(accessSection).toContain(
    `<w:tblW w:type="dxa" w:w="${MAIN_PAGE_CONTENT_WIDTH}"/>`,
  );
  expect(accessSection).toContain(`<w:gridCol w:w="${BODY_TITLE_WIDTH}"/>`);
  expect(accessSection).toContain(`<w:gridCol w:w="${BODY_COLUMN_GAP}"/>`);
  expect(accessSection).toContain(`<w:gridCol w:w="${MAIN_BODY_CONTENT_WIDTH}"/>`);
});

test("empty rich text fields start in plain text mode", async ({ page }) => {
  await page.goto("http://localhost:3002");

  const editors = page.locator(".ProseMirror");
  const count = await editors.count();

  for (let index = 0; index < count; index += 1) {
    await editors.nth(index).evaluate((node) => (node as HTMLElement).focus());
    await page.keyboard.type(`plain-${index}`);
  }

  for (let index = 0; index < count; index += 1) {
    const html = await editors.nth(index).evaluate((node) => node.innerHTML);
    expect(html).not.toContain("<strong>");
  }
});

test("enter after bold starts plain text", async ({ page }) => {
  await page.goto("http://localhost:3002");

  const editor = page.locator(".ProseMirror").first();
  await editor.evaluate((node) => (node as HTMLElement).focus());
  await expect(editor).toBeFocused();
  await page.waitForTimeout(100);
  await page.keyboard.press("ControlOrMeta+b");
  await page.waitForTimeout(100);
  await page.keyboard.type("Bold");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Normal");

  await expect(editor).toContainText("Normal");
  const html = await editor.evaluate((node) => node.innerHTML);
  expect(html).toContain("<strong>");
  expect(html).toContain("<p>Normal</p>");
});

test("rich text pending changes flush when the editor unmounts", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "__MEMO_RICH_TEXT_CHANGE_DELAY_MS__", {
      configurable: true,
      value: 5_000,
    });
  });
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    metadata: {
      ...completeDraft().metadata,
      memoType: "Nasional",
    },
    referenceEnabled: true,
    reference: richText(""),
  });

  const editor = page.locator('[data-field-id="reference"] .ProseMirror');
  await editor.fill("Referensi belum terflush");
  await page.getByLabel("Tampilkan Referensi").uncheck();
  await page.getByLabel("Tampilkan Referensi").check();

  await expect(page.locator('[data-field-id="reference"] .ProseMirror')).toContainText(
    "Referensi belum terflush",
  );
});

test("double click does not enable bold typing", async ({ page }) => {
  await page.goto("http://localhost:3002");

  const editor = page.locator(".ProseMirror").first();
  await editor.click();
  await page.keyboard.type("Plain");
  await editor.dblclick();
  await page.keyboard.type("Still plain");

  const html = await editor.evaluate((node) => node.innerHTML);
  expect(html).not.toContain("<strong>");
});

test("collaboration panel starts a shareable worker room", async ({ page }) => {
  await page.goto("http://localhost:3002");

  await expect(page.getByRole("button", { name: "Start Collab" })).toBeVisible();
  await expect(page.getByText(/^Microsoft:/)).toHaveCount(0);
  await expect(page.getByText("Personal Draft")).toBeVisible();
  await expect(page.getByText("Offline")).toBeVisible();
  await expect(page.getByText("Users: 1")).toBeVisible();
  await expect(page.getByText("Last synced: -")).toBeVisible();

  await page.getByRole("button", { name: "Start Collab" }).click();
  const identityDialog = page.getByRole("dialog", { name: "Isi nama kolaborator" });
  await expect(identityDialog).toBeVisible();
  await expect(page).not.toHaveURL(/room=/);
  await identityDialog.getByLabel("Nama *").fill("Maker Collab");
  await identityDialog.getByRole("button", { name: "Lanjut" }).click();
  await expect(page.getByRole("button", { name: "Restart Collab" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy Link" })).toBeVisible();
  await expect(page).toHaveURL(/room=/);

  await page.getByRole("button", { name: "Komentar Review" }).click();
  await expect(page.getByRole("heading", { name: "Audit Log" })).toHaveCount(0);
  const popupBox = await page.locator("#review-comments-popup").boundingBox();
  expect(popupBox?.width).toBeGreaterThanOrEqual(600);
  await page.getByRole("button", { name: "Add Comment" }).click();
  await expect(page.getByRole("heading", { name: "Isi nama kolaborator" })).toHaveCount(0);
});

test("Power Apps launch uses the Microsoft name and creates a portal-only room link", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(
    "http://localhost:3002/?source=powerapps&pa_name=Alex%20Microsoft&pa_oid=9d18c2ab-539b-4e26-8d96-38c5f51b07aa",
  );

  await expect(page.getByText("Microsoft: Alex Microsoft", { exact: true })).toBeVisible();
  await expect(page.getByText("Microsoft 365 Draft", { exact: true })).toBeVisible();
  await expect.poll(() => new URL(page.url()).searchParams.has("source")).toBe(false);
  await expect.poll(() => new URL(page.url()).searchParams.has("pa_name")).toBe(false);
  await expect.poll(() => new URL(page.url()).searchParams.has("pa_oid")).toBe(false);
  await page.getByRole("button", { name: "Start Collab" }).click();
  await expect(page.getByRole("dialog", { name: "Isi nama kolaborator" })).toHaveCount(0);
  await expect(page).toHaveURL(/room=m365_[0-9a-f]{16}/);

  await page.getByRole("button", { name: "Copy Link" }).click();
  const copiedLink = await page.evaluate(() => navigator.clipboard.readText());
  const copiedUrl = new URL(copiedLink);
  expect(copiedUrl.hostname).toBe("apps.powerapps.com");
  expect(copiedUrl.searchParams.get("room")).toMatch(/^m365_[0-9a-f]{16}$/);
  expect(copiedUrl.searchParams.has("pa_name")).toBe(false);
  expect(copiedUrl.searchParams.has("pa_oid")).toBe(false);
});

test("a Microsoft room opened directly routes back through Power Apps", async ({ page }) => {
  const roomId = "m365_0123456789abcdef";
  await page.goto(`http://localhost:3002/?room=${roomId}`);

  await expect(page.getByRole("heading", { name: "Buka room ini melalui Power Apps" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Isi nama kolaborator" })).toHaveCount(0);
  const portalLink = page.getByRole("link", { name: "Buka Memo Generator" });
  await expect(portalLink).toHaveAttribute("href", /apps\.powerapps\.com\/play\//);
  await expect(portalLink).toHaveAttribute("href", new RegExp(`room=${roomId}`));
  await expect(page.getByText("Tautan langsung tanpa room Microsoft tetap menggunakan mode bebas")).toBeVisible();
  await expect(page.getByText(/Cloudflare/i)).toHaveCount(0);
});

test("collaboration syncs metadata fields between pages", async ({ browser }) => {
  const firstContext = await browser.newContext();
  const secondContext = await browser.newContext();
  const first = await firstContext.newPage();
  const second = await secondContext.newPage();
  const sentDrafts: unknown[] = [];
  const sentMessageTypes: string[] = [];
  const pageErrors: string[] = [];
  let observedSockets = 0;
  second.on("pageerror", (error) => pageErrors.push(error.stack ?? error.message));
  second.on("websocket", (socket) => {
    observedSockets += 1;
    socket.on("framesent", (frame) => {
      const text = typeof frame.payload === "string"
        ? frame.payload
        : Buffer.isBuffer(frame.payload)
          ? frame.payload.toString("utf8")
          : "";
      if (!text) return;
      try {
        const message = JSON.parse(text) as { type?: string; draft?: unknown };
        if (message.type) sentMessageTypes.push(message.type);
        if (message.type === "draft-save") sentDrafts.push(message.draft);
      } catch {
        // Ignore non-JSON websocket frames.
      }
    });
  });

  await first.goto("http://localhost:3002");
  await first.getByRole("button", { name: "Start Collab" }).click();
  const firstIdentityDialog = first.getByRole("dialog", { name: "Isi nama kolaborator" });
  await firstIdentityDialog.getByLabel("Nama *").fill("Collaborator One");
  await firstIdentityDialog.getByRole("button", { name: "Lanjut" }).click();
  await expect(first).toHaveURL(/room=/);

  await second.goto(first.url());
  const secondIdentityDialog = second.getByRole("dialog", { name: "Isi nama kolaborator" });
  await expect(secondIdentityDialog).toBeVisible();
  await secondIdentityDialog.getByLabel("Nama *").fill("Collaborator Two");
  await secondIdentityDialog.getByRole("button", { name: "Lanjut" }).click();
  await expect(first.getByText("Users: 2")).toBeVisible({ timeout: 20000 });
  await expect(second.getByText("Users: 2")).toBeVisible({ timeout: 20000 });
  expect(observedSockets).toBe(1);
  await second.getByLabel("Nama Project").fill("Collab Nama Project");
  await second.waitForTimeout(1_000);
  await expect(second.getByLabel("Nama Project")).toHaveValue("Collab Nama Project");
  await expect.poll(() => sentMessageTypes).toContain("draft-save");
  expect(sentDrafts.length).toBeGreaterThan(0);
  expect(validateMemoDraftPayload(sentDrafts.at(-1))).toEqual({ ok: true });
  expect(pageErrors).toEqual([]);

  await expect(first.getByLabel("Nama Project")).toHaveValue("Collab Nama Project", {
    timeout: 10000,
  });
  await expect(first.locator("aside").getByText("Verifikasi Pilot Implementasi Collab Nama Project").first()).toBeVisible();

  await firstContext.close();
  await secondContext.close();
});

test("collaboration hydrates a joiner from the room owner before allowing writes", async ({ browser }) => {
  const ownerContext = await browser.newContext();
  const joinerContext = await browser.newContext();
  const owner = await ownerContext.newPage();
  const joiner = await joinerContext.newPage();

  await owner.goto("http://localhost:3002");
  await owner.getByLabel("Nama Project").fill("Data Pemilik Room");
  await owner.getByRole("button", { name: "Start Collab" }).click();
  const ownerIdentityDialog = owner.getByRole("dialog", { name: "Isi nama kolaborator" });
  await ownerIdentityDialog.getByLabel("Nama *").fill("Pemilik Room");
  await expect(owner.getByLabel("Nama Project")).toHaveValue("Data Pemilik Room");
  await ownerIdentityDialog.getByRole("button", { name: "Lanjut" }).click();
  await expect(owner).toHaveURL(/room=/);
  await expect(owner.getByText("Saved")).toBeVisible({ timeout: 20000 });
  await expect(owner.getByLabel("Nama Project")).toHaveValue("Data Pemilik Room");

  await joiner.goto("http://localhost:3002");
  await joiner.getByLabel("Nama Project").fill("Draft Lokal Peserta");
  await joiner.waitForTimeout(3500);
  await joiner.goto(owner.url());
  const joinerIdentityDialog = joiner.getByRole("dialog", { name: "Isi nama kolaborator" });
  await joinerIdentityDialog.getByLabel("Nama *").fill("Peserta Baru");
  await joinerIdentityDialog.getByRole("button", { name: "Lanjut" }).click();
  await expect(owner.getByText("Users: 2")).toBeVisible({ timeout: 20000 });
  await expect(joiner.getByText("Users: 2")).toBeVisible({ timeout: 20000 });

  await expect(joiner.getByLabel("Nama Project")).toHaveValue("Data Pemilik Room", {
    timeout: 20000,
  });
  await joiner.waitForTimeout(2000);
  await expect(owner.getByLabel("Nama Project")).toHaveValue("Data Pemilik Room");

  await ownerContext.close();
  await joinerContext.close();
});

const projectNameField = (page: Page) => page.locator('[data-field-id="projectName"] input');
const initialsField = (page: Page) => page.locator('[data-field-id="initials"] input');

test("edits to different fields never overwrite each other for collaborators", async ({ browser }) => {
  const ownerContext = await browser.newContext();
  const joinerContext = await browser.newContext();
  const owner = await ownerContext.newPage();
  const joiner = await joinerContext.newPage();

  await owner.goto("http://localhost:3002");
  await owner.getByRole("button", { name: "Start Collab" }).click();
  const ownerDialog = owner.getByRole("dialog", { name: "Isi nama kolaborator" });
  await ownerDialog.getByLabel("Nama *").fill("Pemilik Room");
  await ownerDialog.getByRole("button", { name: "Lanjut" }).click();
  await expect(owner).toHaveURL(/room=/);
  await expect(owner.getByText("Saved")).toBeVisible({ timeout: 20000 });

  await joiner.goto(owner.url());
  const joinerDialog = joiner.getByRole("dialog", { name: "Isi nama kolaborator" });
  await joinerDialog.getByLabel("Nama *").fill("Peserta Room");
  await joinerDialog.getByRole("button", { name: "Lanjut" }).click();
  await expect(joiner.getByText("Users: 2")).toBeVisible({ timeout: 20000 });

  // Both type at nearly the same moment, into different fields.
  await projectNameField(owner).fill("Proyek Bersama");
  await initialsField(joiner).fill("AXM");

  // Each page has to end up with both edits, whichever order they landed in.
  await expect(initialsField(owner)).toHaveValue("AXM", { timeout: 20000 });
  await expect(projectNameField(owner)).toHaveValue("Proyek Bersama", { timeout: 20000 });
  await expect(projectNameField(joiner)).toHaveValue("Proyek Bersama", { timeout: 20000 });
  await expect(initialsField(joiner)).toHaveValue("AXM", { timeout: 20000 });

  // The result has to stay put; a save must never bounce between the two pages.
  await owner.waitForTimeout(4000);
  await expect(projectNameField(owner)).toHaveValue("Proyek Bersama");
  await expect(initialsField(owner)).toHaveValue("AXM");
  await expect(projectNameField(joiner)).toHaveValue("Proyek Bersama");
  await expect(initialsField(joiner)).toHaveValue("AXM");

  await ownerContext.close();
  await joinerContext.close();
});

test("a later edit to one field keeps the other collaborator's field intact", async ({ browser }) => {
  const ownerContext = await browser.newContext();
  const joinerContext = await browser.newContext();
  const owner = await ownerContext.newPage();
  const joiner = await joinerContext.newPage();

  await owner.goto("http://localhost:3002");
  await owner.getByRole("button", { name: "Start Collab" }).click();
  const ownerDialog = owner.getByRole("dialog", { name: "Isi nama kolaborator" });
  await ownerDialog.getByLabel("Nama *").fill("Pemilik Room");
  await ownerDialog.getByRole("button", { name: "Lanjut" }).click();
  await expect(owner).toHaveURL(/room=/);
  await expect(owner.getByText("Saved")).toBeVisible({ timeout: 20000 });

  await joiner.goto(owner.url());
  const joinerDialog = joiner.getByRole("dialog", { name: "Isi nama kolaborator" });
  await joinerDialog.getByLabel("Nama *").fill("Peserta Room");
  await joinerDialog.getByRole("button", { name: "Lanjut" }).click();
  await expect(joiner.getByText("Users: 2")).toBeVisible({ timeout: 20000 });

  await initialsField(owner).fill("AAA");
  await expect(initialsField(joiner)).toHaveValue("AAA", { timeout: 20000 });

  // The joiner now writes a different field without re-reading the first one.
  await projectNameField(joiner).fill("Proyek Peserta");
  await expect(projectNameField(owner)).toHaveValue("Proyek Peserta", { timeout: 20000 });

  await owner.waitForTimeout(3000);
  await expect(initialsField(owner)).toHaveValue("AAA");
  await expect(initialsField(joiner)).toHaveValue("AAA");

  await ownerContext.close();
  await joinerContext.close();
});

test("review comments can be added to a field and focused", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const longComment = `Perbaiki nama project ${"komentarpanjang".repeat(28)}`;

  await page.getByRole("button", { name: "Komentar Review" }).click();
  await page.getByRole("button", { name: "Add Comment" }).click();
  const identityDialog = page.getByRole("dialog", { name: "Isi nama kolaborator" });
  await expect(identityDialog).toBeVisible();
  await identityDialog.getByLabel("Nama *").fill("Reviewer A");
  await identityDialog.getByRole("button", { name: "Lanjut" }).click();
  await page.getByLabel("Nama Project").click();
  await expect(page.getByLabel("Nama Reviewer")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Komentar *" }).fill(longComment);
  await page.getByRole("button", { name: "Simpan" }).click();

  await expect(page.getByRole("button", { name: "Lihat field: Nama Project" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Audit Log" })).toHaveCount(0);
  const commentBody = page.locator("[data-review-comment-body]");
  await expect(commentBody).toHaveCount(1);
  await expect(commentBody).toHaveText(longComment);
  expect(
    await commentBody.evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBe(true);
  expect((await commentBody.boundingBox())?.height).toBeGreaterThan(40);
  await page.getByRole("button", { name: "Lihat field: Nama Project" }).click();
  await expect(page.locator('[data-field-id="projectName"]')).toHaveClass(/review-target-highlight/);

  await page.getByRole("button", { name: "Balas komentar" }).click();
  await page.getByRole("textbox", { name: "Balasan *" }).fill("Sudah diperbaiki");
  await page.getByRole("button", { name: "Kirim balasan" }).click();
  await expect(page.getByText("Sudah diperbaiki", { exact: true })).toBeVisible();

  await page.reload();
  const recoveryDialog = page.getByRole("dialog", { name: "Draft tersimpan ditemukan" });
  await recoveryDialog.getByRole("button", { name: "Pulihkan draft" }).click();
  await page.getByRole("button", { name: "Komentar Review" }).click();
  await page.getByRole("button", { name: "Add Comment" }).click();
  await expect(page.getByRole("heading", { name: "Isi nama kolaborator" })).toHaveCount(0);
});

test("appendix preview omits the only section heading", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const appendixTable = page.locator("aside table").last();
  await expect(appendixTable.getByText("A.", { exact: true })).toHaveCount(0);
  await expect(appendixTable.getByText("Verifikasi Landing Page Pemol Giro Badan (SEEDS)", { exact: true })).toHaveCount(0);
  await expect(appendixTable).toContainText("1.");
});

test("appendix preserves parent labels and resets letters per date", async ({ page }) => {
  const base = completeDraft();
  const scenario = base.appendixScenarios[0];
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...base,
    scenarioLetterResetPerDate: true,
    appendixScenarios: [
      {
        ...scenario,
        id: "single-root-row",
        dateGroupId: "single-hierarchy-date",
        startDate: "2026-07-09",
        endDate: "2026-07-09",
        sectionGroupId: "single-root",
        section: "Bagian Tunggal",
        headingPath: [{ id: "single-root", title: "Bagian Tunggal" }],
        scenario: richText("Skenario bagian tunggal"),
      },
      {
        ...scenario,
        id: "single-child-row",
        dateGroupId: "single-hierarchy-date",
        startDate: "2026-07-09",
        endDate: "2026-07-09",
        sectionGroupId: "single-root",
        section: "Bagian Tunggal",
        headingPath: [
          { id: "single-root", title: "Bagian Tunggal" },
          { id: "single-child", title: "Subbagian Tunggal" },
        ],
        scenario: richText("Skenario subbagian tunggal"),
      },
      {
        ...scenario,
        id: "single-grandchild-row",
        dateGroupId: "single-hierarchy-date",
        startDate: "2026-07-09",
        endDate: "2026-07-09",
        sectionGroupId: "single-root",
        section: "Bagian Tunggal",
        headingPath: [
          { id: "single-root", title: "Bagian Tunggal" },
          { id: "single-child", title: "Subbagian Tunggal" },
          { id: "single-grandchild", title: "Sub-subbagian Tunggal" },
        ],
        scenario: richText("Skenario sub-subbagian tunggal"),
      },
      {
        ...scenario,
        id: "multiple-alpha-row",
        dateGroupId: "multiple-hierarchy-date",
        startDate: "2026-07-10",
        endDate: "2026-07-10",
        sectionGroupId: "multiple-alpha",
        section: "Bagian Alpha",
        headingPath: [{ id: "multiple-alpha", title: "Bagian Alpha" }],
        scenario: richText("Skenario bagian alpha"),
      },
      {
        ...scenario,
        id: "multiple-beta-row",
        dateGroupId: "multiple-hierarchy-date",
        startDate: "2026-07-10",
        endDate: "2026-07-10",
        sectionGroupId: "multiple-beta",
        section: "Bagian Beta",
        headingPath: [{ id: "multiple-beta", title: "Bagian Beta" }],
        scenario: richText("Skenario bagian beta"),
      },
    ],
  });

  const appendixTable = page.locator('aside article[data-page-kind="appendix"] table').last();
  const headingRow = (title: string) => appendixTable
    .getByText(title, { exact: true })
    .locator("xpath=ancestor::tr[1]");

  await expect(appendixTable.getByText("Bagian Tunggal", { exact: true })).toHaveCount(1);
  await expect(headingRow("Subbagian Tunggal").locator("td").first()).toHaveText("A.1");
  await expect(headingRow("Sub-subbagian Tunggal").locator("td").first()).toHaveText("A.1.1");
  await expect(headingRow("Bagian Alpha").locator("td").first()).toHaveText("A");
  await expect(headingRow("Bagian Beta").locator("td").first()).toHaveText("B");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const appendixXml = documentTableAround(
    await documentXmlFrom(await downloadPromise),
    ">Hasil/Keterangan</w:t>",
  );
  const docxRow = (title: string) => {
    const textIndex = appendixXml.indexOf(title);
    expect(textIndex).toBeGreaterThan(-1);
    return appendixXml.slice(
      appendixXml.lastIndexOf("<w:tr", textIndex),
      appendixXml.indexOf("</w:tr>", textIndex) + "</w:tr>".length,
    );
  };

  expect(docxRow("Bagian Tunggal")).toContain(">A</w:t>");
  expect(docxRow("Subbagian Tunggal")).toContain(">A.1</w:t>");
  expect(docxRow("Sub-subbagian Tunggal")).toContain(">A.1.1</w:t>");
  expect(docxRow("Bagian Alpha")).toContain(">A</w:t>");
  expect(docxRow("Bagian Beta")).toContain(">B</w:t>");
});

test("lampiran toggle shows attachment list in preview", async ({ page }) => {
  await page.goto("http://localhost:3002");

  const attachmentsPanel = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Lampiran", exact: true }) })
    .first();

  await expect(attachmentsPanel.getByLabel("Tidak")).toBeChecked();
  await expect(attachmentsPanel.getByLabel("Daftar lampiran")).toHaveCount(0);

  await attachmentsPanel.getByLabel("Ya").check();
  await attachmentsPanel.getByLabel("Daftar lampiran").fill(
    [
      "Draft SE Perihal: Pengembangan Pembukaan Rekening Giro Badan",
      "Skenario Pilot Implementasi BDS Web Gen 2 versi 4.3.0",
    ].join("\n"),
  );

  await expect(page.locator("aside")).toContainText("Bersama dengan memo ini dilampirkan:");
  await expect(page.locator("aside")).toContainText(
    "•Draft SE Perihal: Pengembangan Pembukaan Rekening Giro Badan",
  );
});

test("appendix hierarchy adds date, section, and scenario in place", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const appendixPanel = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Lampiran Skenario" }) })
    .first();

  const sectionInputs = appendixPanel.locator('[data-field-id^="scenario-section-"] textarea');
  await expect(sectionInputs).toHaveCount(1);
  await appendixPanel.getByRole("button", { name: "Bagian", exact: true }).click();
  await expect(sectionInputs).toHaveCount(2);
  await expect(sectionInputs.nth(0)).toBeEnabled();
  await expect(sectionInputs.nth(1)).toBeEnabled();

  await expect(appendixPanel.getByRole("button", { name: "Skenario", exact: true })).toHaveCount(2);
  await appendixPanel.getByRole("button", { name: "Skenario", exact: true }).first().click();
  await expect(appendixPanel.getByText("Skenario 2")).toBeVisible();

  await expect(appendixPanel.getByRole("button", { name: "Tanggal", exact: true })).toHaveCount(1);
  await appendixPanel.getByRole("button", { name: "Tanggal", exact: true }).click();
  await expect(appendixPanel.getByRole("button", { name: "Tanggal", exact: true })).toHaveCount(2);
});

test("Lingkup wording uses only project name and document borders stay PDF-safe", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const wording = "Berikut adalah fitur pengembangan pada BDS Web Gen 2 versi 4.3.0:";
  await expect(page.locator("aside").getByText(wording, { exact: true })).toBeVisible();
  await expect(
    page.locator("aside").getByText(
      "Berikut adalah fitur pengembangan pada Pilot Implementasi BDS Web Gen 2 versi 4.3.0:",
      { exact: true },
    ),
  ).toHaveCount(0);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  expect(xml).toContain(wording);
  expect(xml).not.toContain(
    "Berikut adalah fitur pengembangan pada Pilot Implementasi BDS Web Gen 2 versi 4.3.0:",
  );
  expect(xml).not.toContain('w:val="single" w:color="0F172A" w:sz="6"');
  expect(xml).not.toContain('w:val="single" w:color="1F2937" w:sz="4"');
  const appendixTable = documentTableAround(xml, ">Hasil/Keterangan</w:t>");
  expect(appendixTable).not.toContain("<w:tblCellSpacing");
  expect(appendixTable).not.toMatch(/<w:tblPr>[\s\S]*?<w:shd\b[^>]*w:fill="000000"[^>]*\/>/);
  expect(appendixTable).not.toMatch(
    /<w:(?:top|left|bottom|right|insideH|insideV)\b[^>]*w:val="single"[^>]*w:sz="12"/,
  );
});

test("draft JSON import drops Excel _x000D_ carriage-return escapes", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const draft = completeDraft();
  await importDraft(page, {
    ...draft,
    appendixScenarios: [{
      ...draft.appendixScenarios[0],
      scenario: richText("Input password TB_PASSWORD_WIFI_x000D_"),
      expectedResult: richText("Tampil layar login_x000D_\nTampil tombol verifikasi"),
    }],
  });

  await expect(page.locator("aside").getByText("_x000D_")).toHaveCount(0);
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  expect(xml).toContain("TB_PASSWORD_WIFI");
  expect(xml).not.toContain("_x000D_");
});

test("schedule keeps the complete date range together in preview and DOCX", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    pilotSchedule: { startDate: "2026-06-12", endDate: "2026-06-19" },
  });

  const scheduleSection = page
    .locator("aside section")
    .filter({ has: page.getByRole("heading", { name: "Jadwal Verifikasi Pilot Implementasi", exact: true }) });
  const date = scheduleSection.locator("[data-schedule-date]");
  await expect(date).toHaveText("12-19 Juni 2026");
  await expect(date).toHaveClass(/whitespace-nowrap/);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  expect(xml).toContain("12\u201119\u00A0Juni\u00A02026");
});

test("schedule combines a shared year across different months in preview and DOCX", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    pilotSchedule: { startDate: "2026-07-23", endDate: "2026-08-04" },
  });

  const expected = "23 Juli - 4 Agustus 2026";
  await expect(page.locator("[data-schedule-date]")).toHaveText(expected);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  const docxExpected = expected.replaceAll("-", "\u2011").replaceAll(" ", "\u00A0");
  expect(xml).toContain(docxExpected);
  expect(xml).not.toContain(expected.replaceAll(" ", "\u00A0"));
  expect(xml).not.toContain("23\u201131\u00A0Juli\u00A0dan\u00A01\u20114\u00A0Agustus\u00A02026");
});

test("all memo calendars share grouped-date rules in preview and DOCX", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const selectedDates = [
    "2026-08-05",
    "2026-08-06",
    "2026-08-07",
    "2026-08-15",
    "2026-08-20",
    "2026-08-28",
    "2026-09-04",
  ];
  const expected = "5-7, 15, 20, 28 Agustus, dan 4 September 2026";
  await importDraft(page, {
    ...completeDraft(),
    pilotSchedule: {
      startDate: selectedDates[0],
      endDate: selectedDates.at(-1),
      dates: selectedDates,
    },
    activities: completeDraft().activities.map((row) => ({
      ...row,
      startDate: selectedDates[0],
      endDate: selectedDates.at(-1),
      dates: selectedDates,
    })),
    appendixScenarios: completeDraft().appendixScenarios.map((row) => ({
      ...row,
      startDate: selectedDates[0],
      endDate: selectedDates.at(-1),
      dates: selectedDates,
    })),
  });

  await expect(page.locator("[data-schedule-date]")).toHaveText(expected);
  await expect(page.locator('aside [data-preview-field-id^="activity-date-"]').filter({ hasText: expected })).toBeVisible();
  await expect(page.locator('aside article[data-page-kind="appendix"]').getByText(expected, { exact: true })).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  expect(xml).toContain(expected.replaceAll("-", "\u2011").replaceAll(" ", "\u00A0"));
  const plainXmlText = xml.replaceAll("\u2011", "-").replace(/<[^>]+>/g, "").replaceAll("\u00A0", " ");
  expect(plainXmlText.split(expected).length - 1).toBeGreaterThanOrEqual(3);
  expect(xml).not.toContain("dan\u00A028\u00A0Agustus,\u00A0dan");
});

test("activity and appendix dates share individual grouping, punctuation, month, and year rules", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const cases = [
    {
      id: "activity-date-range",
      dates: ["10/08/2026", "11/08/2026", "12/08/2026"],
      expected: "10-12 Agustus 2026",
    },
    {
      id: "activity-date-two-single",
      dates: ["2026-08-10", "2026-08-12"],
      expected: "10 dan 12 Agustus 2026",
    },
    {
      id: "activity-date-three-single",
      dates: ["2026-08-14", "2026-08-10", "2026-08-12", "2026-08-12"],
      expected: "10, 12, dan 14 Agustus 2026",
    },
    {
      id: "activity-date-mixed",
      dates: ["2026-08-10", "2026-08-11", "2026-08-12", "2026-08-14"],
      expected: "10-12 dan 14 Agustus 2026",
    },
    {
      id: "activity-date-two-parts-with-range",
      dates: ["2026-08-11", "2026-08-12", "2026-08-22"],
      expected: "11-12 dan 22 Agustus 2026",
    },
    {
      id: "activity-date-two-month-ranges",
      dates: ["2026-08-11", "2026-08-12", "2026-09-21", "2026-09-22", "2026-09-23"],
      expected: "11-12 Agustus dan 21-23 September 2026",
    },
    {
      id: "activity-date-three-month-groups",
      dates: ["2026-08-11", "2026-08-12", "2026-09-11", "2026-10-30"],
      expected: "11-12 Agustus, 11 September, dan 30 Oktober 2026",
    },
    {
      id: "activity-date-four-mixed-parts",
      dates: ["2026-08-11", "2026-08-12", "2026-08-22", "2026-08-23", "2026-08-25", "2026-08-27"],
      expected: "11-12, 22-23, 25, dan 27 Agustus 2026",
    },
    {
      id: "activity-date-cross-month-single-conjunction",
      dates: [
        "2026-08-05",
        "2026-08-06",
        "2026-08-07",
        "2026-08-15",
        "2026-08-20",
        "2026-08-28",
        "2026-09-04",
      ],
      expected: "5-7, 15, 20, 28 Agustus, dan 4 September 2026",
    },
    {
      id: "activity-date-cross-month-gap",
      dates: ["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31", "2026-11-01", "2026-11-03"],
      expected: "26 Oktober - 1 dan 3 November 2026",
    },
    {
      id: "activity-date-cross-month",
      dates: ["2026-08-31", "2026-09-01"],
      expected: "31 Agustus - 1 September 2026",
    },
    {
      id: "activity-date-cross-year",
      dates: ["2026-12-31", "2027-01-01"],
      expected: "31 Desember 2026 - 1 Januari 2027",
    },
  ];
  const scenarioBase = completeDraft().appendixScenarios[0];

  await importDraft(page, {
    ...completeDraft(),
    activities: cases.map((item, index) => ({
      id: item.id,
      startDate: item.dates[0],
      endDate: item.dates.at(-1),
      dates: item.dates,
      owner: `PIC ${index + 1}`,
      activity: richText(`Aktivitas aturan tanggal ${index + 1}`),
    })),
    appendixScenarios: cases.map((item, index) => ({
      ...scenarioBase,
      id: `scenario-${item.id}`,
      dateGroupId: `scenario-date-${item.id}`,
      sectionGroupId: `scenario-section-${item.id}`,
      startDate: item.dates[0],
      endDate: item.dates.at(-1),
      dates: item.dates,
      section: `Bagian aturan tanggal ${index + 1}`,
      scenario: richText(`Skenario aturan tanggal ${index + 1}`),
      expectedResult: richText(`Hasil aturan tanggal ${index + 1}`),
      pic: `PIC Skenario ${index + 1}`,
    })),
  });

  for (const item of cases) {
    await expect(
      page.locator(`aside [data-preview-field-id="activity-date-${item.id}"]`).filter({
        hasText: item.expected,
      }).first(),
    ).toBeVisible();
    await expect(
      page.locator(`[data-field-id="scenario-date-scenario-${item.id}"] button`),
    ).toContainText(item.expected);
    await expect(
      page.locator(`aside [data-preview-field-id="scenario-date-scenario-${item.id}"]`).filter({
        hasText: item.expected,
      }).first(),
    ).toBeVisible();
  }

  const previewTypography = await page
    .locator('aside [data-preview-field-id="activity-date-activity-date-range"]')
    .first()
    .evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        fontFamily: style.fontFamily,
        fontSize: style.fontSize,
        fontStyle: style.fontStyle,
        fontWeight: style.fontWeight,
        textTransform: style.textTransform,
      };
    });
  expect(previewTypography.fontFamily).toContain("Times New Roman");
  expect(previewTypography.fontSize).toBe("14.67px");
  expect(previewTypography.fontStyle).toBe("normal");
  expect(previewTypography.fontWeight).toBe("400");
  expect(previewTypography.textTransform).toBe("none");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  const plainXmlText = xml.replace(/<[^>]+>/g, "");
  for (const item of cases) {
    expect(plainXmlText.split(item.expected).length - 1).toBeGreaterThanOrEqual(2);
  }
  const dateIndex = xml.indexOf(cases[0].expected);
  const dateParagraph = xml.slice(xml.lastIndexOf("<w:p>", dateIndex), xml.indexOf("</w:p>", dateIndex));
  expect(dateParagraph).toContain('<w:sz w:val="22"/>');
  expect(dateParagraph).toContain('<w:jc w:val="center"/>');
});

test("activity Hari ini adds to the existing individual date selection", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    activities: [{
      ...completeDraft().activities[0],
      startDate: "2020-01-01",
      endDate: "2020-01-01",
      dates: ["2020-01-01"],
    }],
    appendixScenarios: completeDraft().appendixScenarios.map((row) => ({
      ...row,
      startDate: "2020-01-01",
      endDate: "2020-01-01",
      dates: ["2020-01-01"],
    })),
  });

  await page.locator('[data-field-id="activity-date-activity-test"] button').click();
  const popup = page.locator("[data-date-range-popup]");
  await expect(popup).toContainText("Klik satu tanggal · tahan dan geser untuk rentang");
  await popup.getByRole("button", { name: "Hari ini", exact: true }).click();
  await popup.getByRole("button", { name: "Done", exact: true }).click();

  const today = new Date();
  const todayText = new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(today);
  await expect(page.locator('aside [data-preview-field-id="activity-date-activity-test"]').first()).toHaveText(
    `1 Januari 2020 dan ${todayText}`,
  );

  const scenarioDateField = page.locator('[data-field-id="scenario-date-scenario-test"]');
  await scenarioDateField.getByRole("button").click();
  const scenarioPopup = page.locator("[data-date-range-popup]");
  await expect(scenarioPopup).toContainText("Klik satu tanggal · tahan dan geser untuk rentang");
  await scenarioPopup.getByRole("button", { name: "Hari ini", exact: true }).click();
  await scenarioPopup.getByRole("button", { name: "Done", exact: true }).click();
  await expect(scenarioDateField.getByRole("button")).toContainText(`1 Januari 2020 dan ${todayText}`);
});

test("activity calendar clicks do not fill gaps between individually selected dates", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    activities: [{
      ...completeDraft().activities[0],
      startDate: "2026-08-10",
      endDate: "2026-08-10",
      dates: ["2026-08-10"],
    }],
    appendixScenarios: completeDraft().appendixScenarios.map((row) => ({
      ...row,
      startDate: "2026-08-10",
      endDate: "2026-08-10",
      dates: ["2026-08-10"],
    })),
  });

  const activityDateField = page.locator('[data-field-id="activity-date-activity-test"]');
  await activityDateField.getByRole("button").click();
  const popup = page.locator("[data-date-range-popup]");
  await popup.locator('[data-date-value="2026-08-12"]').click();
  await popup.getByRole("button", { name: "Done", exact: true }).click();
  await expect(activityDateField.getByRole("button")).toContainText("10 dan 12 Agustus 2026");

  await activityDateField.getByRole("button").click();
  await popup.locator('[data-date-value="2026-08-12"]').click();
  await popup.getByRole("button", { name: "Done", exact: true }).click();
  await expect(activityDateField.getByRole("button")).toContainText("10 Agustus 2026");

  const scenarioDateField = page.locator('[data-field-id="scenario-date-scenario-test"]');
  await scenarioDateField.getByRole("button").click();
  await expect(popup).toContainText("Klik satu tanggal · tahan dan geser untuk rentang");
  await popup.locator('[data-date-value="2026-08-12"]').click();
  await popup.getByRole("button", { name: "Done", exact: true }).click();
  await expect(scenarioDateField.getByRole("button")).toContainText("10 dan 12 Agustus 2026");

  await scenarioDateField.getByRole("button").click();
  await popup.locator('[data-date-value="2026-08-12"]').click();
  await popup.getByRole("button", { name: "Done", exact: true }).click();
  await expect(scenarioDateField.getByRole("button")).toContainText("10 Agustus 2026");
});

test("calendar day clicks keep previous selected dates and compress adjacent days", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    pilotSchedule: {
      startDate: "2026-07-03",
      endDate: "2026-07-03",
      dates: ["2026-07-03"],
    },
  });

  await page.locator('[data-field-id="schedule"] button').click();
  const popup = page.locator("[data-date-range-popup]");
  await popup.getByRole("button", { name: "4", exact: true }).first().click();
  await popup.getByRole("button", { name: "7", exact: true }).first().click();
  await popup.getByRole("button", { name: "Done", exact: true }).click();

  await expect(page.locator("[data-schedule-date]")).toHaveText("3-4 dan 7 Juli 2026");
});

test("Hari ini uses the browser local date before 07.00 Bangkok", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-07-23T18:00:00.000Z"));
  await page.goto("http://localhost:3002");

  await page.locator('[data-field-id="schedule"] button').click();
  const popup = page.locator("[data-date-range-popup]");
  await popup.getByRole("button", { name: "Hari ini" }).click();
  await popup.getByRole("button", { name: "Done" }).click();

  await expect(page.locator("[data-schedule-date]")).toHaveText("24 Juli 2026");
});

test("invalid ISO calendar dates are removed during draft import", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    pilotSchedule: {
      startDate: "2026-02-31",
      endDate: "2026-02-31",
      dates: ["2026-02-31"],
    },
  });

  await expect(page.locator('[data-field-id="schedule"] button')).toContainText("Pilih tanggal");
});

test("every memo calendar supports additive single dates and inclusive reverse drag", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    pilotSchedule: {
      startDate: "2026-07-01",
      endDate: "2026-07-01",
      dates: ["2026-07-01"],
    },
    activities: completeDraft().activities.map((row) => ({
      ...row,
      startDate: "2026-07-01",
      endDate: "2026-07-01",
      dates: ["2026-07-01"],
    })),
    appendixScenarios: completeDraft().appendixScenarios.map((row) => ({
      ...row,
      startDate: "2026-07-01",
      endDate: "2026-07-01",
      dates: ["2026-07-01"],
    })),
  });

  for (const fieldSelector of [
    '[data-field-id="schedule"]',
    '[data-field-id="activity-date-activity-test"]',
    '[data-field-id="scenario-date-scenario-test"]',
  ]) {
    await page.locator(fieldSelector).getByRole("button").click();
    const popup = page.locator("[data-date-range-popup]");
    await expect(popup).toContainText("Klik satu tanggal · tahan dan geser untuk rentang");
    await popup.locator('[data-date-value="2026-07-07"]').dragTo(
      popup.locator('[data-date-value="2026-07-03"]'),
    );
    await popup.locator('[data-date-value="2026-07-10"]').click();
    await popup.getByRole("button", { name: "Done", exact: true }).click();
  }

  await expect(page.locator("[data-schedule-date]")).toHaveText("1, 3-7, dan 10 Juli 2026");
  await expect(page.locator('[data-field-id="activity-date-activity-test"] button')).toContainText(
    "1, 3-7, dan 10 Juli 2026",
  );
  await expect(page.locator('[data-field-id="scenario-date-scenario-test"] button')).toContainText(
    "1, 3-7, dan 10 Juli 2026",
  );
});

test("table rich text removes trailing empty paragraphs after lists", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    developmentRows: [{
      id: "development-list-trim",
      item: richText("Daftar pengembangan"),
      description: richListWithTrailingEmpty("orderedList", ["Pertama", "Kedua"]),
    }],
  });

  const descriptionCell = page.locator("aside td").filter({ hasText: "Pertama" });
  await expect(descriptionCell).toHaveCount(1);
  await expect(descriptionCell.locator(".preview-rich-text > p")).toHaveCount(0);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  const secondIndex = xml.indexOf("Kedua");
  const cellEnd = xml.indexOf("</w:tc>", secondIndex);
  const tail = xml.slice(xml.indexOf("</w:p>", secondIndex) + 6, cellEnd);
  expect(tail).not.toContain("<w:p>");
});

test("duplicate scenario dates remain independent range groups", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const scenarioBase = completeDraft().appendixScenarios[0];
  await importDraft(page, {
    ...completeDraft(),
    appendixScenarios: [
      { ...scenarioBase, id: "same-date-1", dateGroupId: "same-date-group-1" },
      {
        ...scenarioBase,
        id: "same-date-2",
        dateGroupId: "same-date-group-2",
        sectionGroupId: "same-date-section-2",
        section: "Bagian kedua",
      },
    ],
  });

  const appendixPanel = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Lampiran Skenario" }) })
    .first();
  const dateButtons = appendixPanel.getByRole("button", { name: /Tanggal \d+ \*/ });
  await expect(dateButtons).toHaveCount(2);
  await expect(dateButtons.nth(0)).toContainText("7-21 Mei 2026");
  await expect(dateButtons.nth(1)).toContainText("7-21 Mei 2026");

  await dateButtons.nth(1).click();
  const popup = page.locator("[data-date-range-popup]");
  await popup.getByRole("button", { name: "24", exact: true }).click();
  await popup.getByRole("button", { name: "25", exact: true }).click();
  await popup.getByRole("button", { name: "Done", exact: true }).click();

  await expect(dateButtons.nth(0)).toContainText("7-21 Mei 2026");
  await expect(dateButtons.nth(1)).toContainText("24-25 Mei 2026");
});

test("appendix date and section groups expose hierarchy drag handles", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const scenarioBase = completeDraft().appendixScenarios[0];
  await importDraft(page, {
    ...completeDraft(),
    appendixScenarios: [
      {
        ...scenarioBase,
        id: "drag-a",
        dateGroupId: "drag-date-a",
        sectionGroupId: "drag-section-a",
        section: "Bagian Alpha",
      },
      {
        ...scenarioBase,
        id: "drag-b",
        dateGroupId: "drag-date-b",
        sectionGroupId: "drag-section-b",
        startDate: "2026-06-01",
        endDate: "2026-06-02",
        section: "Bagian Beta",
      },
    ],
  });

  const appendixPanel = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Lampiran Skenario" }) })
    .first();
  await expect(appendixPanel.getByRole("button", { name: "Ubah urutan tanggal 1" })).toBeVisible();
  await expect(appendixPanel.getByRole("button", { name: "Ubah urutan tanggal 2" })).toBeVisible();
  await expect(appendixPanel.getByRole("button", { name: "Ubah urutan bagian A" })).toHaveCount(2);
  const dateGroups = appendixPanel.locator("[data-scenario-date-group]");
  await expect(dateGroups).toHaveCount(2);
  await expect(dateGroups.nth(0)).toContainText("Bagian Alpha");
  await expect(dateGroups.nth(1)).toContainText("Bagian Beta");
});

test("preview field click and mandatory validation share temporary yellow focus", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const previewProject = page.locator('[data-preview-field-id="projectName"]').first();
  await expect(previewProject).toBeVisible();
  await previewProject.click();
  const projectField = page.locator('[data-field-id="projectName"]');
  await expect(projectField).toHaveClass(/field-jump-highlight/);
  await expect(page.getByLabel("Nama Project")).toBeFocused();
  await expect(projectField).not.toHaveClass(/field-jump-highlight/, { timeout: 3500 });

  await page.getByLabel("Nama Project").fill("");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  await expect(projectField).toHaveClass(/field-jump-highlight/);
  await expect(page.getByLabel("Nama Project")).toBeFocused();
  await expect(projectField).not.toHaveClass(/field-jump-highlight/, { timeout: 3500 });
});

test("Kepada and Dari preview fields navigate to their connected editor fields", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  await page
    .locator('aside [data-preview-field-id="recipient-recipient-test"]')
    .filter({ hasText: /^Kepada$/ })
    .first()
    .click();
  const recipientField = page.locator('[data-field-id="recipient-recipient-test"]');
  await expect(recipientField).toHaveClass(/field-jump-highlight/);
  await expect(recipientField.locator("input")).toBeFocused();

  await page
    .locator('aside [data-preview-field-id="bureau"]')
    .filter({ hasText: /^Dari$/ })
    .first()
    .click();
  const bureauField = page.locator('[data-field-id="bureau"]');
  await expect(bureauField).toHaveClass(/field-jump-highlight/);
  await expect(bureauField.locator("select")).toBeFocused();
});

test("review comments layout matches unresolved and resolved references", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const createdAt = "2026-06-18T13:48:00.000Z";
  await importDraft(page, {
    ...completeDraft(),
    reviewComments: [
      {
        id: "review-open",
        type: "field",
        targetId: "projectName",
        targetLabel: "Nama Project",
        path: [],
        text: "Perlu diperbaiki",
        author: "asdas",
        resolved: false,
        createdAt,
        updatedAt: createdAt,
        replies: [{ id: "reply-open", text: "Sudah dicek", author: "asdas", createdAt }],
      },
      {
        id: "review-resolved",
        type: "field",
        targetId: "contact-name-contact-test",
        targetLabel: "PIC",
        path: [],
        text: "asdsadsaa",
        author: "asdas",
        resolved: true,
        createdAt,
        updatedAt: createdAt,
        replies: [],
      },
    ],
    reviewAuditLog: [
      {
        id: "audit-created-open",
        action: "comment-created",
        actor: "asdas",
        description: "Dibuat",
        commentId: "review-open",
        targetLabel: "Nama Project",
        createdAt,
      },
      {
        id: "audit-reply-open",
        action: "comment-replied",
        actor: "asdas",
        description: "Reply dibuat",
        commentId: "review-open",
        targetLabel: "Nama Project",
        createdAt,
      },
      {
        id: "audit-created-resolved",
        action: "comment-created",
        actor: "asdas",
        description: "Dibuat",
        commentId: "review-resolved",
        targetLabel: "PIC",
        createdAt,
      },
      {
        id: "audit-resolved",
        action: "comment-resolved",
        actor: "asdas",
        description: "Solved",
        commentId: "review-resolved",
        targetLabel: "PIC",
        createdAt,
      },
    ],
  });

  await page.getByRole("button", { name: "Komentar Review" }).click();
  const popup = page.locator("#review-comments-popup");
  const box = await popup.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(680);
  await expect(popup.getByText("1 unresolved, 1 resolved", { exact: true })).toBeVisible();
  const addButton = popup.getByRole("button", { name: "Add Comment" });
  expect((await addButton.boundingBox())?.height).toBeGreaterThanOrEqual(44);

  const unresolved = popup.locator('[data-review-comment-status="unresolved"]');
  const resolved = popup.locator('[data-review-comment-status="resolved"]');
  await expect(unresolved).toHaveCount(1);
  await expect(resolved).toHaveCount(1);
  await expect(resolved).toContainText("Solved oleh asdas");
  await expect(resolved.getByRole("button", { name: "Log Comment (2)" })).toBeVisible();
  await resolved.getByRole("button", { name: "Log Comment (2)" }).click();
  await expect(resolved.locator("[data-review-comment-log-entry]")).toHaveCount(2);
  const actions = resolved.locator("[data-review-comment-action]");
  for (let index = 0; index < await actions.count(); index += 1) {
    expect((await actions.nth(index).boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
});

test("scenario header aligns its delete action", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const row = page.locator("[data-scenario-row]").first();
  const header = row.locator("[data-scenario-header]");
  const remove = row.getByRole("button", { name: "Hapus skenario" });
  await expect(row).toHaveCount(1);

  const headerBox = await header.boundingBox();
  const removeBox = await remove.boundingBox();
  expect(headerBox).toBeTruthy();
  expect(removeBox).toBeTruthy();
  expect(Math.abs(
    (headerBox?.y ?? 0) + (headerBox?.height ?? 0) / 2 -
    ((removeBox?.y ?? 0) + (removeBox?.height ?? 0) / 2),
  )).toBeLessThanOrEqual(2);
});

test("appendix sections can move between date groups", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1800 });
  await page.goto("http://localhost:3002");
  const scenarioBase = completeDraft().appendixScenarios[0];
  await importDraft(page, {
    ...completeDraft(),
    appendixScenarios: [
      {
        ...scenarioBase,
        id: "cross-date-alpha",
        dateGroupId: "cross-date-a",
        sectionGroupId: "cross-section-alpha",
        section: "Bagian Alpha",
      },
      {
        ...scenarioBase,
        id: "cross-date-beta",
        dateGroupId: "cross-date-b",
        sectionGroupId: "cross-section-beta",
        startDate: "2026-06-01",
        endDate: "2026-06-02",
        section: "Bagian Beta",
      },
    ],
  });

  const dateGroups = page.locator("[data-scenario-date-group]");
  await expect(dateGroups).toHaveCount(2);
  const source = dateGroups.nth(0).getByRole("button", { name: "Ubah urutan bagian A" });
  const target = dateGroups.nth(1).getByRole("button", { name: "Ubah urutan bagian A" });
  await source.dragTo(target);

  await expect(dateGroups).toHaveCount(1);
  await expect(dateGroups.nth(0)).toContainText("Bagian Alpha");
  await expect(dateGroups.nth(0)).toContainText("Bagian Beta");
});

test("appendix scenarios can move between sections and date groups", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1800 });
  await page.goto("http://localhost:3002");
  const scenarioBase = completeDraft().appendixScenarios[0];
  await importDraft(page, {
    ...completeDraft(),
    appendixScenarios: [
      {
        ...scenarioBase,
        id: "move-scenario-alpha",
        dateGroupId: "move-date-a",
        sectionGroupId: "move-section-a",
        section: "Bagian Alpha",
        pic: "PIC Alpha",
      },
      {
        ...scenarioBase,
        id: "move-scenario-stay",
        dateGroupId: "move-date-a",
        sectionGroupId: "move-section-a",
        section: "Bagian Alpha",
        pic: "PIC Tetap",
      },
      {
        ...scenarioBase,
        id: "move-scenario-beta",
        dateGroupId: "move-date-b",
        sectionGroupId: "move-section-b",
        startDate: "2026-06-01",
        endDate: "2026-06-02",
        section: "Bagian Beta",
        pic: "PIC Beta",
      },
    ],
  });

  const dateGroups = page.locator("[data-scenario-date-group]");
  await expect(dateGroups).toHaveCount(2);
  const source = dateGroups.nth(0).getByRole("button", { name: "Ubah urutan skenario 1" });
  const target = dateGroups.nth(1).getByRole("button", { name: "Ubah urutan skenario 1" });
  await source.dragTo(target);

  await expect(dateGroups.nth(0).locator("[data-scenario-row]")).toHaveCount(1);
  await expect(dateGroups.nth(1).locator("[data-scenario-row]")).toHaveCount(2);
  await expect(dateGroups.nth(1).locator('[data-field-id="scenario-pic-move-scenario-alpha"]')).toHaveCount(1);
});

test("clicking a scenario drag handle does not reorder scenarios", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const scenarioBase = completeDraft().appendixScenarios[0];
  await importDraft(page, {
    ...completeDraft(),
    appendixScenarios: [
      {
        ...scenarioBase,
        id: "click-first",
        sectionGroupId: "click-section",
        pic: "PIC Pertama",
      },
      {
        ...scenarioBase,
        id: "click-second",
        sectionGroupId: "click-section",
        pic: "PIC Kedua",
      },
    ],
  });

  const scenarioRows = page.locator("[data-scenario-row]");
  await page.getByRole("button", { name: "Ubah urutan skenario 1" }).click();

  await expect(
    scenarioRows.nth(0).locator('[data-field-id="scenario-pic-click-first"]'),
  ).toHaveCount(1);
  await expect(
    scenarioRows.nth(1).locator('[data-field-id="scenario-pic-click-second"]'),
  ).toHaveCount(1);
});

test("appendix scenarios can reorder inside the same section", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const scenarioBase = completeDraft().appendixScenarios[0];
  await importDraft(page, {
    ...completeDraft(),
    appendixScenarios: [
      {
        ...scenarioBase,
        id: "reorder-scenario-first",
        dateGroupId: "reorder-date",
        sectionGroupId: "reorder-section",
        pic: "PIC Pertama",
      },
      {
        ...scenarioBase,
        id: "reorder-scenario-second",
        dateGroupId: "reorder-date",
        sectionGroupId: "reorder-section",
        pic: "PIC Kedua",
      },
    ],
  });

  const dateGroup = page.locator("[data-scenario-date-group]").first();
  await dateGroup.getByRole("button", { name: "Ubah urutan skenario 1" }).dragTo(
    dateGroup.getByRole("button", { name: "Ubah urutan skenario 2" }),
  );

  const scenarioRows = dateGroup.locator("[data-scenario-row]");
  await expect(scenarioRows.nth(0).locator('[data-field-id="scenario-pic-reorder-scenario-second"]')).toHaveCount(1);
  await expect(scenarioRows.nth(1).locator('[data-field-id="scenario-pic-reorder-scenario-first"]')).toHaveCount(1);
});

test("editor and preview split can be resized", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("http://localhost:3002");

  const editor = page.locator("[data-editor-pane]");
  const separator = page.getByRole("separator", { name: "Geser pembagi input dan preview" });
  const before = await editor.boundingBox();
  const separatorBox = await separator.boundingBox();
  expect(before).toBeTruthy();
  expect(separatorBox).toBeTruthy();

  await page.mouse.move(
    (separatorBox?.x ?? 0) + (separatorBox?.width ?? 0) / 2,
    (separatorBox?.y ?? 0) + 120,
  );
  await page.mouse.down();
  await page.mouse.move((separatorBox?.x ?? 0) + 160, (separatorBox?.y ?? 0) + 120);
  await page.mouse.up();

  const after = await editor.boundingBox();
  expect((after?.width ?? 0) - (before?.width ?? 0)).toBeGreaterThan(100);
});

test("closing sections stay together on their dedicated page", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const closing = page.locator("[data-preview-closing]");
  await expect(closing).toHaveCount(1);
  await expect(closing).toHaveCSS("border-top-width", "1px");

  const firstDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const firstXml = await documentXmlFrom(await firstDownloadPromise);
  const firstClosingIndex = firstXml.indexOf("Demikian informasi ini kami sampaikan");
  const firstClosingParagraph = firstXml.slice(
    firstXml.lastIndexOf("<w:p>", firstClosingIndex),
    firstXml.indexOf("</w:p>", firstClosingIndex),
  );
  expect(firstClosingParagraph).toContain("<w:top");
  expect(firstClosingParagraph).toContain('w:before="220"');

  await importDraft(page, {
    ...completeDraft(),
    metadata: {
      ...completeDraft().metadata,
      accessLinkEnabled: false,
      accessLink: "",
    },
    developmentRows: [],
    activities: [],
    attachmentsEnabled: false,
    attachments: "",
  });
  await page.getByRole("button", {name: "Ganti draft", exact: true}).click();
  await expect(closing).toHaveCSS("border-top-width", "1px");
});

test("review comments use 18px text throughout", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const createdAt = "2026-06-18T13:48:00.000Z";
  await importDraft(page, {
    ...completeDraft(),
    reviewComments: [{
      id: "review-font",
      type: "field",
      targetId: "projectName",
      targetLabel: "Nama Project",
      path: [],
      text: "Ukuran komentar",
      author: "Reviewer",
      resolved: false,
      createdAt,
      updatedAt: createdAt,
      replies: [{ id: "reply-font", text: "Ukuran balasan", author: "Reviewer", createdAt }],
    }],
  });

  await page.getByRole("button", { name: "Komentar Review" }).click();
  const popup = page.locator("#review-comments-popup");
  for (const target of [
    popup.getByRole("heading", { name: "Komentar Review" }),
    popup.locator("[data-review-comment-body]"),
    popup.locator("[data-review-reply-body]"),
    popup.getByRole("button", { name: "Lihat field: Nama Project" }),
  ]) {
    await expect(target).toHaveCSS("font-size", "18px");
  }
});

test("DOCX keeps one non-overlapping grid for Word PDF/XPS", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, pdfBorderStressDraft());

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  for (const marker of [">Keterangan</w:t>", ">Waktu</w:t>"]) {
    expectStableTableLevelGrid(documentTableAround(xml, marker));
  }

  const appendixTable = documentTableAround(xml, ">Hasil/Keterangan</w:t>");
  expectAppendixTableLevelGrid(appendixTable);
  const rowAround = (text: string) => {
    const textIndex = appendixTable.indexOf(text);
    expect(textIndex).toBeGreaterThan(-1);
    return appendixTable.slice(
      appendixTable.lastIndexOf("<w:tr", textIndex),
      appendixTable.indexOf("</w:tr>", textIndex) + "</w:tr>".length,
    );
  };
  const dateRow = rowAround("9-10 Juli 2026");
  expect(dateRow.match(/<w:tc\b/g) ?? []).toHaveLength(1);
  expect(dateRow).toContain('<w:gridSpan w:val="4"/>');
  expect(dateRow).toMatch(/<w:shd\b[^>]*w:fill="D9D9D9"/);
  const sectionRow = rowAround("Bagian Alpha");
  expect(sectionRow.match(/<w:tc\b/g) ?? []).toHaveLength(2);
  expect(sectionRow).toContain('<w:gridSpan w:val="3"/>');
  expect(sectionRow.match(/<w:shd\b[^>]*w:fill="D9D9D9"/g) ?? []).toHaveLength(2);
  const scenarioRow = rowAround("Skenario Alpha 1");
  expect(scenarioRow.match(/<w:tc\b/g) ?? []).toHaveLength(4);
  expect(scenarioRow).not.toContain("<w:gridSpan");
  expect(scenarioRow).not.toContain("<w:shd");

  for (const marker of [
    ">Pengantar</w:t>",
    ">Jadwal Verifikasi Pilot Implementasi</w:t>",
    ">Akses Link Verifikasi Pilot Implementasi",
    ">Lampiran</w:t>",
    ">PIC yang Dapat Dihubungi</w:t>",
  ]) {
    const layoutTable = documentTableAround(xml, marker);
    const layoutTableProperties = layoutTable.slice(
      0,
      layoutTable.indexOf("</w:tblPr>") + "</w:tblPr>".length,
    );
    expect(layoutTableProperties).not.toMatch(/<w:tblBorders>[\s\S]*?w:val="single"/);
  }

  for (const marker of [">Kepada</w:t>", ">Nomor Dokumen</w:t>", ">Ditujukan Kepada</w:t>"]) {
    const layoutTable = documentTableAround(xml, marker);
    const layoutTableProperties = layoutTable.slice(
      0,
      layoutTable.indexOf("</w:tblPr>") + "</w:tblPr>".length,
    );
    expect(layoutTableProperties).not.toMatch(/<w:tblBorders>[\s\S]*?w:val="single"/);
    expect(layoutTable).not.toMatch(/<w:tcBorders>[\s\S]*?w:val="single"/);
  }
});

test("DOCX target tables are flat leaf tables with one DXA grid", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, pdfBorderStressDraft());

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);

  const targetTables = [
    {
      marker: ">Keterangan</w:t>",
      width: MAIN_BODY_TABLE_WIDTH,
      grid: bodyTableBaseColumnWidths(DEVELOPMENT_COLUMN_WIDTHS),
    },
    {
      marker: ">Waktu</w:t>",
      width: MAIN_BODY_TABLE_WIDTH,
      grid: bodyTableBaseColumnWidths(ACTIVITY_NUMBERED_COLUMN_WIDTHS),
    },
    { marker: ">Hasil/Keterangan</w:t>", width: 15315, grid: [765, 6435, 6435, 1680] },
  ];

  for (const { marker, width, grid } of targetTables) {
    const markerIndex = xml.indexOf(marker);
    expect(markerIndex).toBeGreaterThan(-1);
    const prefix = xml.slice(0, markerIndex);
    const tableDepth =
      (prefix.match(/<w:tbl(?=[\s>])/g) ?? []).length -
      (prefix.match(/<\/w:tbl>/g) ?? []).length;
    expect(tableDepth).toBe(1);

    const targetTable = documentTableAround(xml, marker);
    expect(targetTable.match(/<w:tbl(?=[\s>])/g) ?? []).toHaveLength(1);
    expect(targetTable).not.toContain("<w:tblCellSpacing");
    expect(targetTable).not.toMatch(/<w:tcW\b[^>]*w:type="pct"/);
    expect(targetTable).toContain(`<w:tblW w:type="dxa" w:w="${width}"/>`);
    expect(
      [...targetTable.matchAll(/<w:gridCol w:w="(\d+)"\/>/g)].map((match) => Number(match[1])),
    ).toEqual(grid);
    if (marker === ">Hasil/Keterangan</w:t>") {
      expectAppendixTableLevelGrid(targetTable);
    } else {
      expectStableTableLevelGrid(targetTable);
    }
  }

  for (const [sectionMarker, targetMarker] of [
    [">Lingkup Pengembangan</w:t>", ">Keterangan</w:t>"],
    [">Aktivitas Cabang dan Unit Kerja</w:t>", ">Waktu</w:t>"],
  ]) {
    const wrapperTable = documentTableAround(xml, sectionMarker);
    expect(wrapperTable).not.toContain(targetMarker);
    const wrapperProperties = wrapperTable.match(/<w:tblPr\b[\s\S]*?<\/w:tblPr>/)?.[0] ?? "";
    expect(wrapperProperties).not.toContain("<w:tblCellSpacing");
    expect(wrapperProperties).not.toMatch(/<w:shd\b[^>]*w:fill="000000"/);
    for (const edge of ["top", "left", "bottom", "right", "insideH", "insideV"]) {
      expect(wrapperProperties).toMatch(new RegExp(`<w:${edge}\\b[^>]*w:val="nil"`));
    }
  }

  const visibleTableBorders = (xml.match(/<w:tblBorders>[\s\S]*?<\/w:tblBorders>/g) ?? [])
    .filter((borders) => /w:val="single"/.test(borders));
  expect(visibleTableBorders).toHaveLength(0);
  expect(xml.match(/<w:tblCellSpacing\b/g) ?? []).toHaveLength(0);
  expect(xml.match(/<w:tblPr>[\s\S]*?<w:shd\b[^>]*w:fill="000000"[^>]*\/>/g) ?? []).toHaveLength(0);
});

test("DOCX defines Times New Roman as the default main-document font", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const { styles } = await docxPartsFrom(await downloadPromise);
  const defaults = styles.match(/<w:docDefaults>[\s\S]*?<\/w:docDefaults>/)?.[0] ?? "";

  expect(defaults).toBeTruthy();
  for (const attribute of ["ascii", "hAnsi", "eastAsia", "cs"]) {
    expect(defaults).toMatch(new RegExp(`w:${attribute}="Times New Roman"`));
  }
});

test("DOCX appendix rows keep compact margins after the PDF-safe border increase", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  const appendixTable = documentTableAround(xml, ">Hasil/Keterangan</w:t>");

  expect(appendixTable).toContain('<w:top w:type="dxa" w:w="30"/>');
  expect(appendixTable).toContain('<w:bottom w:type="dxa" w:w="30"/>');
  expect(appendixTable).not.toContain('<w:top w:type="dxa" w:w="35"/>');
  expect(appendixTable).not.toContain('<w:bottom w:type="dxa" w:w="35"/>');
});

test("appendix hierarchy wraps section metadata and supports expand or collapse all", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    appendixScenarios: completeDraft().appendixScenarios.map((row) => ({
      ...row,
      section: "Verifikasi setoran tunai di BDS IDS dengan menggunakan menu yang sangat panjang untuk cabang",
    })),
  });

  const panel = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Lampiran Skenario" }) })
    .first();
  const title = panel.locator("[data-scenario-section-title]").first();
  const count = panel.locator("[data-scenario-section-count]").first();
  const titleBox = await title.boundingBox();
  const countBox = await count.boundingBox();
  expect(titleBox).toBeTruthy();
  expect(countBox).toBeTruthy();
  expect(countBox?.y).toBeGreaterThan((titleBox?.y ?? 0) + 8);

  const toggleAll = panel.locator("[data-appendix-toggle-all]");
  await expect(toggleAll).toHaveCount(1);
  await expect(toggleAll).toHaveAccessibleName("Collapse All");
  await expect(toggleAll).toHaveAttribute("aria-expanded", "true");
  await toggleAll.click();
  await expect(panel.locator("details[open]")).toHaveCount(0);
  await expect(toggleAll).toHaveAccessibleName("Expand All");
  await expect(toggleAll).toHaveAttribute("aria-expanded", "false");
  await toggleAll.click();
  await expect(panel.locator("details[open]")).toHaveCount(await panel.locator("details").count());
  await expect(toggleAll).toHaveAccessibleName("Collapse All");
});

test("a newly added scenario stays expanded", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const panel = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Lampiran Skenario" }) })
    .first();
  await panel.getByRole("button", { name: "Skenario", exact: true }).click();

  const scenarios = panel.locator("details[data-scenario-row]");
  await expect(scenarios).toHaveCount(2);
  await expect(scenarios.last()).toHaveAttribute("open", "");
});

test("preview navigation reveals a collapsed appendix field before highlighting it", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const panel = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Lampiran Skenario" }) })
    .first();
  await panel.getByRole("button", { name: "Collapse All" }).click();
  await page.locator('aside [data-preview-field-id="scenario-text-scenario-test"]').click();

  await expect(panel.locator("details[open]")).toHaveCount(3);
  await expect(page.locator('[data-field-id="scenario-text-scenario-test"]')).toHaveClass(/field-jump-highlight/);
  await expect(page.locator('[data-field-id="scenario-text-scenario-test"] .ProseMirror')).toBeFocused();
});

test("comment mode accepts preview hyperlinks and uses clean scenario labels", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  await page.getByRole("button", { name: "Komentar Review" }).click();
  await page.getByRole("button", { name: "Add Comment" }).click();
  const identityDialog = page.getByRole("dialog", { name: "Isi nama kolaborator" });
  await identityDialog.getByLabel("Nama *").fill("Reviewer Hyperlink");
  await identityDialog.getByRole("button", { name: "Lanjut" }).click();

  await page.locator('aside [data-preview-field-id="accessLink"] a').click();
  const commentDialog = page.getByRole("dialog", { name: "Tambah komentar" });
  await expect(commentDialog).toContainText("URL Akses");
  await commentDialog.getByRole("button", { name: "Batal" }).click();

  await page.locator('aside [data-preview-field-id="recipient-recipient-test"]').filter({
    hasText: /^Kepada$/,
  }).first().click();
  await expect(page.getByRole("dialog", { name: "Tambah komentar" })).toContainText("Jabatan / Unit");
  await page.getByRole("dialog", { name: "Tambah komentar" }).getByRole("button", { name: "Batal" }).click();

  await page.locator('aside [data-preview-field-id="bureau"]').filter({
    hasText: /^Dari$/,
  }).first().click();
  await expect(page.getByRole("dialog", { name: "Tambah komentar" })).toContainText("Bureau UAT");
  await page.getByRole("dialog", { name: "Tambah komentar" }).getByRole("button", { name: "Batal" }).click();

  await page.locator('[data-field-id="scenario-text-scenario-test"] .ProseMirror').click();
  await expect(page.getByRole("dialog", { name: "Tambah komentar" })).toContainText("Skenario");
  await expect(page.getByRole("dialog", { name: "Tambah komentar" })).not.toContainText("scenario-text-scenario-test");
});

test("save draft uses the project name followed by MEMO", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save" }).click();
  await expect((await downloadPromise).suggestedFilename()).toBe("BDS Web Gen 2 versi 4.3.0_MEMO.json");
});

test("personal draft is offered for recovery after reload", async ({
  page,
}) => {
  await page.goto("http://localhost:3002");
  await page.getByLabel("Nama Project").fill("Draft Sementara");
  await expect(page.getByText("Belum dibagikan", { exact: true })).toBeVisible();

  await page.reload();

  const recoveryDialog = page.getByRole("dialog", { name: "Draft tersimpan ditemukan" });
  await expect(recoveryDialog).toBeVisible();
  await recoveryDialog.getByRole("button", { name: "Pulihkan draft" }).click();

  await expect(page.getByLabel("Nama Project")).toHaveValue("Draft Sementara");
  await expect(page.getByRole("button", { name: "Start Collab" })).toBeVisible();
  await expect(page.getByText("Personal Draft", { exact: true })).toBeVisible();
});

test("legacy personal draft is ignored and removed on entry", async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "memo-builder-fresh:blank-draft-v2",
      JSON.stringify({ metadata: { projectName: "Draft Lama" } }),
    );
  });

  await page.goto("http://localhost:3002");

  await expect(page.getByLabel("Nama Project")).toHaveValue("");
  await expect(page.locator("[data-draft-error]")).toHaveCount(0);
  await expect(
    page.evaluate(() => window.localStorage.getItem("memo-builder-fresh:blank-draft-v2")),
  ).resolves.toBeNull();
});

test("invalid draft JSON reports an error and leaves the file input reusable", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const input = page.locator("[data-draft-import-input]");
  const invalidFile = {
    name: "invalid-draft.json",
    mimeType: "application/json",
    buffer: Buffer.from("{invalid"),
  };

  await input.setInputFiles(invalidFile);
  await expect(page.locator("[data-draft-error]")).toBeVisible();
  await expect(input).toHaveValue("");
  await input.setInputFiles(invalidFile);
  await expect(page.locator("[data-draft-error]")).toBeVisible();
});

test("DOCX template failure is visible and releases the export button", async ({ page }) => {
  await page.route("**/template-assets/validation-template.docx", (route) =>
    route.fulfill({ status: 503, body: "unavailable" })
  );
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const generate = page.getByRole("button", { name: "Buat dokumen Word cepat" });
  await generate.click();

  await expect(page.locator("[data-draft-error]")).toContainText("HTTP 503");
  await expect(generate).toBeEnabled();
});

test("memo list bullets, appendix title, signer wrapping, and DOCX borders follow the document rules", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const longTitle = "Kepala Sub-Divisi/Senior Adviser/Adviser/Senior Officer/Officer untuk Operasional Nasional";
  const longName = "NAMA PEJABAT DENGAN EMPAT KATA";
  await importDraft(page, {
    ...completeDraft(),
    contacts: [
      { id: "contact-a", name: "Nama A", email: "a@example.com" },
      { id: "contact-b", name: "Nama B", email: "b@example.com" },
    ],
    signers: [
      { id: "signer-short", name: "SILVIAN", title: "Application & User Acceptance Test Bureau Head A" },
      { id: "signer-long", name: longName, title: longTitle },
    ],
  });

  await expect(page.locator('aside [data-memo-list-marker="bullet"]')).toHaveCount(4);
  await expect(page.locator('aside [data-memo-list-marker="bullet"]').first()).toHaveText("•");
  await expect(page.locator('aside article[data-page-kind="appendix"] h2').first()).toHaveCSS("font-size", "13.33px");
  const signerRows = page.locator("aside [data-preview-signer-row]");
  await expect(signerRows).toHaveCount(2);
  const firstNameBox = await signerRows.nth(0).locator("strong").boundingBox();
  const secondNameBox = await signerRows.nth(1).locator("strong").boundingBox();
  const firstSeparatorBox = await signerRows.nth(0).locator("span").nth(0).boundingBox();
  const firstTitleBox = await signerRows.nth(0).locator("[data-preview-signer-title]").boundingBox();
  const secondTitleBox = await signerRows.nth(1).locator("[data-preview-signer-title]").boundingBox();
  expect((firstSeparatorBox?.x ?? 0) - ((firstNameBox?.x ?? 0) + (firstNameBox?.width ?? 0))).toBeGreaterThanOrEqual(2);
  expect((firstTitleBox?.x ?? 0) - ((firstSeparatorBox?.x ?? 0) + (firstSeparatorBox?.width ?? 0))).toBeGreaterThanOrEqual(2);
  expect((secondTitleBox?.x ?? 0) - (firstTitleBox?.x ?? 0)).toBeGreaterThan(40);
  expect(secondNameBox?.height).toBeLessThanOrEqual(firstNameBox?.height ?? 0);
  expect(secondTitleBox?.height).toBeGreaterThan(20);

  const pageWidths = await page.locator("aside [data-preview-page-content]").evaluateAll((nodes) =>
    nodes.map((node, index) => {
      const pageRect = node.getBoundingClientRect();
      const offenders = Array.from(node.querySelectorAll("*")).flatMap((child) => {
        const rect = child.getBoundingClientRect();
        return rect.right > pageRect.right + 1
          ? [`${child.tagName}.${child.className}: ${Math.round(rect.right - pageRect.right)}`]
          : [];
      });
      return { index, clientWidth: node.clientWidth, scrollWidth: node.scrollWidth, offenders: offenders.slice(0, 8) };
    }),
  );
  expect(pageWidths.filter(({ clientWidth, scrollWidth }) => scrollWidth > clientWidth + 1), JSON.stringify(pageWidths)).toEqual([]);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  expect(xml.match(/(?:•|&#x2022;)/g)?.length ?? 0).toBeGreaterThanOrEqual(4);
  const appendixTable = documentTableAround(xml, ">Hasil/Keterangan</w:t>");
  expectAppendixTableLevelGrid(appendixTable);
  expect(appendixTable).not.toContain("<w:tblCellSpacing");

  const appendixTitleIndex = xml.indexOf("Lampiran - Skenario");
  const appendixTitleParagraph = xml.slice(
    xml.lastIndexOf("<w:p>", appendixTitleIndex),
    xml.indexOf("</w:p>", appendixTitleIndex),
  );
  expect(appendixTitleParagraph).toContain('<w:sz w:val="20"/>');
  expect(appendixTitleParagraph).not.toContain('<w:sz w:val="22"/>');

  const signerIndex = xml.indexOf("SILVIAN");
  const signerParagraph = xml.slice(
    xml.lastIndexOf("<w:p>", signerIndex),
    xml.indexOf("</w:p>", signerIndex),
  );
  expect(signerParagraph).toContain("Application &amp; User Acceptance Test Bureau Head A");
  expect(xml).toContain(longName.replaceAll(" ", "\u00A0"));
  expect(xml.lastIndexOf("<w:tbl>", signerIndex)).toBeLessThan(
    xml.lastIndexOf("</w:tbl>", signerIndex),
  );
});

test("DOCX signer title wraps with a hanging indent aligned like preview", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const signerName = "PUTRI RIAWAN PATAMORGANA ERIKA NINDATI";
  const signerTitle = `Officer ${"d".repeat(80)}`;
  await importDraft(page, {
    ...completeDraft(),
    signers: [{ id: "signer-pdf-wrap", name: signerName, title: signerTitle }],
  });

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  const normalizedName = signerName.replaceAll(" ", "\u00A0");
  const signerIndex = xml.indexOf("PUTRI");
  const titleIndex = xml.indexOf("Officer", signerIndex);
  expect(signerIndex).toBeGreaterThan(-1);
  expect(titleIndex).toBeGreaterThan(signerIndex);
  expect(xml).toContain(normalizedName);
  const signerParagraph = xml.slice(
    xml.lastIndexOf("<w:p>", signerIndex),
    xml.indexOf("</w:p>", signerIndex) + "</w:p>".length,
  );
  const indent = signerParagraph.match(/<w:ind\b[^>]*\/>/)?.[0] ?? "";
  const left = Number(indent.match(/w:left="(\d+)"/)?.[1]);
  const hanging = Number(indent.match(/w:hanging="(\d+)"/)?.[1]);

  expect(indent).toContain("w:hanging");
  expect(left - hanging).toBe(BODY_COLUMN_INDENT);
  expect(signerParagraph.replaceAll("\u200B", "")).toContain(signerTitle);
});

test("closing, tembusan, and initials use the same page when they fit", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    contacts: Array.from({ length: 6 }, (_, index) => ({
      id: `contact-pack-${index}`,
      name: `PIC ${index + 1}`,
      email: `pic${index + 1}@example.com`,
    })),
    signers: [
      { id: "signer-pack-a", name: "SILVIAN", title: "Application & User Acceptance Test Bureau Head A" },
      { id: "signer-pack-b", name: `ASD${"D".repeat(55)}`, title: "Senior Officer Application & User Acceptance Test Bureau A" },
      { id: "signer-pack-c", name: "TAZYA", title: "Officer Application & User Acceptance Test Bureau A" },
    ],
    ccRecipients: Array.from({ length: 15 }, (_, index) => ({
      id: `cc-pack-${index}`,
      gender: "",
      name: "",
      position: `Unit Kerja Tembusan ${index + 1}`,
    })),
  });

  const closingPage = page.locator('aside article[data-page-kind="main"]').filter({
    has: page.locator("[data-preview-closing]"),
  });
  await expect(closingPage).toHaveCount(1);
  await expect(closingPage.getByText("Tembusan:", { exact: true })).toHaveCount(1);
  await expect(closingPage.getByText("abc/uat-a", { exact: true })).toHaveCount(1);
});

test("all rendered mandatory fields block DOCX generation when empty", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const empty = richText("");
  await importDraft(page, {
    ...completeDraft(),
    metadata: {
      ...completeDraft().metadata,
      memoType: "",
      bureau: "",
      projectName: "",
      autoPerihal: false,
      perihal: "",
      accessLink: "",
    },
    recipients: [{ ...completeDraft().recipients[0], position: "", gender: "" }],
    ccRecipients: [{ ...completeDraft().ccRecipients[0], position: "" }],
    developmentRows: [{ ...completeDraft().developmentRows[0], item: empty, description: empty }],
    pilotSchedule: { startDate: "", endDate: "", dates: [] },
    activities: [{ ...completeDraft().activities[0], startDate: "", endDate: "", dates: [], owner: "", activity: empty }],
    contacts: [{ ...completeDraft().contacts[0], name: "", email: "" }],
    signers: [{ ...completeDraft().signers[0], name: "", title: "" }],
    initials: "",
    initialsBureau: "",
    appendixScenarios: [{
      ...completeDraft().appendixScenarios[0],
      startDate: "",
      endDate: "",
      dates: [],
      section: "",
      scenario: empty,
      expectedResult: empty,
      pic: "",
    }],
  });

  const downloadPromise = page.waitForEvent("download", { timeout: 1200 }).catch(() => null);
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  expect(await downloadPromise).toBeNull();
  for (const id of [
    "memoType",
    "bureau",
    "projectName",
    "perihal",
    "recipient-recipient-test",
    "development-item-development-test",
    "development-description-development-test",
    "schedule",
    "activity-date-activity-test",
    "activity-owner-activity-test",
    "activity-text-activity-test",
    "accessLink",
    "contact-name-contact-test",
    "contact-email-contact-test",
    "signer-name-signer-test",
    "signer-title-signer-test",
    "recipient-cc-test",
    "initials",
    "initialsBureau",
    "scenario-date-scenario-test",
    "scenario-pic-scenario-test",
    "scenario-text-scenario-test",
    "scenario-expected-scenario-test",
  ]) {
    await expect(page.locator(`[data-validation-issue-id="${id}"]`)).toHaveCount(1);
  }
  await expect(page.locator('[data-validation-issue-id="scenario-section-scenario-test"]')).toHaveCount(0);
});

test("one appendix section allows an empty title and exports without a heading row", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    appendixScenarios: [{
      ...completeDraft().appendixScenarios[0],
      section: "",
    }],
  });

  const disabledSection = page.locator('[data-scenario-section-disabled="true"]');
  const sectionTitle = disabledSection.locator("textarea");
  const tooltip = disabledSection.getByRole("tooltip");

  await expect(sectionTitle).toBeDisabled();
  await expect(page.locator('[data-field-id^="scenario-section-"] textarea:enabled')).toHaveCount(0);
  await expect(page.getByText("Tidak perlu diisi", { exact: true })).toBeVisible();
  await expect(tooltip).toHaveText("Tidak perlu diisi jika hanya 1 Bagian/Poin pada Lampiran Skenario Memo");
  await expect(tooltip).toHaveCSS("opacity", "0");
  await disabledSection.hover();
  await expect(tooltip).toHaveCSS("opacity", "1");
  await disabledSection.focus();
  await expect(tooltip).toHaveCSS("opacity", "1");
  await expect(page.locator('aside [data-preview-field-id^="scenario-section-"]')).toHaveCount(0);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const appendixXml = documentTableAround(
    await documentXmlFrom(await downloadPromise),
    ">Hasil/Keterangan</w:t>",
  );
  expect(appendixXml).not.toContain(">A.</w:t>");
});

test("newly added mandatory appendix fields also block DOCX generation", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const appendixPanel = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Lampiran Skenario" }) })
    .first();
  await appendixPanel.getByRole("button", { name: "Bagian", exact: true }).click();

  await expect(appendixPanel.locator('[data-field-id^="scenario-section-"] textarea').nth(0)).toBeVisible();
  await expect(appendixPanel.locator('[data-field-id^="scenario-section-"] textarea').nth(1)).toBeVisible();
  await expect(appendixPanel.locator('[data-field-id^="scenario-section-"] textarea').nth(0)).toBeEnabled();
  await expect(appendixPanel.locator('[data-field-id^="scenario-section-"] textarea').nth(1)).toBeEnabled();
  await expect(appendixPanel.locator('[data-scenario-section-disabled="true"]')).toHaveCount(0);

  const downloadPromise = page.waitForEvent("download", { timeout: 1200 }).catch(() => null);
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  expect(await downloadPromise).toBeNull();
  await expect(
    page.locator("[data-validation-panel]").getByText(/Lampiran Skenario 2: Bagian/),
  ).toHaveCount(1);
});

test("every newly added repeatable mandatory row blocks DOCX generation while empty", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const panel = (heading: string) => page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: heading, exact: true }) })
    .first();
  await panel("Kepada").getByRole("button", { name: "Tambah baris" }).click();
  await panel("Lingkup Pengembangan").getByRole("button", { name: "Row", exact: true }).click();
  await panel("Aktivitas Cabang dan Unit Kerja").getByRole("button", { name: "Aktivitas", exact: true }).click();
  await panel("PIC yang Dapat Dihubungi").getByRole("button", { name: "PIC", exact: true }).click();
  await panel("Signature").getByRole("button", { name: "Signer", exact: true }).click();
  await panel("Tembusan").getByRole("button", { name: "Tambah baris" }).click();

  const downloadPromise = page.waitForEvent("download", { timeout: 1200 }).catch(() => null);
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  expect(await downloadPromise).toBeNull();

  const validation = page.locator("[data-validation-panel]");
  for (const label of [
    "Kepada 2: Jabatan / Unit",
    "Lingkup Pengembangan 2: Item",
    "Lingkup Pengembangan 2: Keterangan",
    "Aktivitas 2: Tanggal",
    "Aktivitas 2: PIC",
    "Aktivitas 2: Aktivitas",
    "PIC yang Dapat Dihubungi 2: Nama",
    "PIC yang Dapat Dihubungi 2: Email",
    "Signature 2: Nama",
    "Signature 2: Jabatan",
    "Tembusan 2: Jabatan / Unit",
  ]) {
    await expect(validation.getByText(label)).toHaveCount(1);
  }
});

test("invalid activity calendar dates block DOCX generation", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    activities: [{
      ...completeDraft().activities[0],
      startDate: "2026-08-10",
      endDate: "2026-08-10",
      dates: ["2026-08-10", "31/02/2026"],
    }],
    appendixScenarios: completeDraft().appendixScenarios.map((row) => ({
      ...row,
      startDate: "2026-08-10",
      endDate: "2026-08-10",
      dates: ["2026-08-10", "31/02/2026"],
    })),
  });

  const downloadPromise = page.waitForEvent("download", { timeout: 1200 }).catch(() => null);
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  expect(await downloadPromise).toBeNull();
  await expect(page.locator('[data-validation-issue-id="activity-date-activity-test"]')).toHaveText(
    "- Aktivitas 1: Tanggal tidak valid",
  );
  await expect(page.locator('[data-validation-issue-id="scenario-date-scenario-test"]')).toHaveText(
    "- Lampiran Skenario 1: Tanggal tidak valid",
  );
});

test("top-level and conditional mandatory fields block DOCX generation", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    metadata: {
      ...completeDraft().metadata,
      bureau: "",
      memoType: "Nasional",
    },
    referenceEnabled: true,
    reference: richText(""),
    initialsBureau: "",
  });

  const downloadPromise = page.waitForEvent("download", { timeout: 1200 }).catch(() => null);
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  expect(await downloadPromise).toBeNull();
  for (const id of ["bureau", "reference", "initialsBureau"]) {
    await expect(page.locator(`[data-validation-issue-id="${id}"]`)).toHaveCount(1);
  }
});

test("Nasional reference editor creates a new bullet when Enter is pressed", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    metadata: {
      ...completeDraft().metadata,
      memoType: "Nasional",
    },
    referenceEnabled: true,
    reference: richText(""),
  });

  const field = page.locator('[data-field-id="reference"]');
  const editor = field.locator(".ProseMirror");
  await expect(editor).toBeVisible();
  await editor.click();
  await field.getByRole("button", { name: "Bullet list" }).click();
  await page.keyboard.type("Referensi pertama");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Referensi kedua");

  await expect(field.locator("ul li")).toHaveCount(2);
  const previewItems = page.locator('aside [data-preview-field-id="reference"] ul li');
  await expect(previewItems).toHaveText(["Referensi pertama", "Referensi kedua"]);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  expect(xml).toContain("• Referensi pertama");
  expect(xml).toContain("• Referensi kedua");
});

test("Pilot memos keep the reference tab and render it in preview and DOCX", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    metadata: {
      ...completeDraft().metadata,
      memoType: "Pilot",
    },
    referenceEnabled: true,
    reference: richText(""),
  });

  const field = page.locator('[data-field-id="reference"]');
  await expect(field).toBeVisible();
  const editor = field.locator(".ProseMirror");

  const blockedDownload = page.waitForEvent("download", { timeout: 1200 }).catch(() => null);
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  expect(await blockedDownload).toBeNull();
  await expect(page.locator('[data-validation-issue-id="reference"]')).toHaveText(
    "- Daftar Referensi",
  );

  await editor.click();
  await page.keyboard.type("Referensi Pilot");

  await expect(page.locator('aside [data-preview-field-id="reference"]')).toContainText(
    "Referensi Pilot",
  );

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await downloadPromise);
  expect(xml).toContain("Referensi Pilot");
});

test("editable multi-line fields auto-resize without oversized empty space", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());

  const activityEditor = page.locator('[data-field-id="activity-text-activity-test"] .ProseMirror');
  const before = await activityEditor.boundingBox();
  expect(before?.height).toBeLessThan(80);
  await activityEditor.click();
  await page.keyboard.press("Control+A");
  await page.keyboard.type("Baris 1\nBaris 2\nBaris 3\nBaris 4\nBaris 5\nBaris 6");
  const after = await activityEditor.boundingBox();
  expect(after?.height).toBeGreaterThan((before?.height ?? 0) + 30);

  const attachments = page.getByLabel("Daftar lampiran");
  const attachmentBefore = await attachments.boundingBox();
  await attachments.fill("Satu\nDua\nTiga\nEmpat\nLima\nEnam");
  const attachmentAfter = await attachments.boundingBox();
  expect(attachmentAfter?.height).toBeGreaterThan(attachmentBefore?.height ?? 0);
});

test("review popup uses a stable opaque surface during collaboration updates", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await page.getByRole("button", { name: "Komentar Review" }).click();
  const popup = page.locator("#review-comments-popup");
  await expect(popup).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(popup).toHaveCSS("backdrop-filter", "none");
});

test("cross-date dragging exposes a visible drop target before release", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1600 });
  await page.goto("http://localhost:3002");
  const scenarioBase = completeDraft().appendixScenarios[0];
  await importDraft(page, {
    ...completeDraft(),
    appendixScenarios: [
      { ...scenarioBase, id: "drag-feedback-a", dateGroupId: "drag-feedback-date-a", sectionGroupId: "drag-feedback-section-a", section: "Bagian Alpha" },
      { ...scenarioBase, id: "drag-feedback-b", dateGroupId: "drag-feedback-date-b", sectionGroupId: "drag-feedback-section-b", startDate: "2026-06-01", endDate: "2026-06-02", section: "Bagian Beta" },
    ],
  });

  const groups = page.locator("[data-scenario-date-group]");
  const source = groups.nth(0).getByRole("button", { name: "Ubah urutan bagian A" });
  const target = groups.nth(1).getByRole("button", { name: "Ubah urutan bagian A" });
  await page.evaluate(() => {
    (window as typeof window & { __dropTargetSeen?: boolean }).__dropTargetSeen = false;
    (window as typeof window & { __maxDropTargets?: number }).__maxDropTargets = 0;
    const observer = new MutationObserver(() => {
      const activeTargets = document.querySelectorAll('[data-drop-target-active="true"]');
      if (activeTargets.length) {
        (window as typeof window & { __dropTargetSeen?: boolean }).__dropTargetSeen = true;
      }
      const state = window as typeof window & { __maxDropTargets?: number };
      state.__maxDropTargets = Math.max(state.__maxDropTargets ?? 0, activeTargets.length);
    });
    observer.observe(document.body, { attributes: true, childList: true, subtree: true });
  });
  await source.dragTo(target);
  expect(await page.evaluate(() =>
    (window as typeof window & { __dropTargetSeen?: boolean }).__dropTargetSeen,
  )).toBe(true);
  expect(await page.evaluate(() =>
    (window as typeof window & { __maxDropTargets?: number }).__maxDropTargets,
  )).toBe(1);
});

for (const memoType of ["Pilot", "Nasional"] as const) {
  test(`regression: ${memoType} single reference is a sentence without a list`, async ({ page }) => {
    await page.goto("http://localhost:3002");
    await importDraft(page, {
      ...completeDraft(),
      metadata: { ...completeDraft().metadata, memoType },
      referenceEnabled: true,
      reference: richList("orderedList", ["Memo nomor 123"]),
    });
    const section = page.locator('aside [data-preview-field-id="reference"]');
    await expect(section).toContainText("Memorandum ini mengacu pada Memo nomor 123.");
    await expect(section.locator("ul, ol")).toHaveCount(0);
    const pending = page.waitForEvent("download");
    await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
    const xml = await documentXmlFrom(await pending);
    const paragraph = docxParagraphWith(xml, "Memo nomor 123");
    expect(paragraph).toContain("Memorandum ini mengacu pada Memo nomor 123.");
    expect(paragraph).not.toContain("•");
    expect(paragraph).not.toContain("<w:numPr>");
  });
}

test("regression: Excel escaped carriage returns keep line breaks and escaped literal tokens", async ({ page }) => {
  const zip = await JSZip.loadAsync(await xlsxBreakAndSectionWorkbook());
  const shared = await zip.file("xl/sharedStrings.xml")!.async("string");
  zip.file("xl/sharedStrings.xml", shared.replace(
    '<si><r><t>Langkah satu alias</t></r><r><br/></r><r><t>Langkah dua</t></r></si>',
    '<si><r><t>Langkah satu_x00</t></r><r><t>0D_\nLangkah dua</t></r></si>',
  ));
  const sheet = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  zip.file("xl/worksheets/sheet1.xml", sheet.replace(
    '<c r="C3" t="s"><v>6</v></c>',
    '<c r="C3" t="inlineStr"><is><t>Hasil satu_x000D_Hasil dua_x000D_\nKode literal _x005F_x000D_</t></is></c>',
  ));
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());
  await page.locator("[data-scenario-import-input]").setInputFiles({
    name: "escaped-breaks.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await zip.generateAsync({ type: "nodebuffer" }),
  });
  await page.getByRole("dialog", { name: "Preview import skenario" })
    .getByRole("button", { name: "Import 1 skenario" }).click();
  const scenario = page.locator("aside .preview-rich-text").filter({ hasText: "Langkah satu" }).first();
  await expect(scenario).not.toContainText("_x000D_");
  await expect(scenario.locator("br")).toHaveCount(1);
  const result = page.locator("aside .preview-rich-text").filter({ hasText: "Hasil satu" }).first();
  await expect(result.locator("br")).toHaveCount(2);
  await expect(result).toContainText("Kode literal _x000D_");
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await pending);
  expect(xml).not.toContain("Langkah satu_x000D_");
  expect(xml).toContain("Kode literal _x000D_");
  expect(docxParagraphWith(xml, "Langkah satu")).toContain("<w:br");
});

test("regression: appendix starts a new page and keeps its next-page landscape section after template splice", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, completeDraft());
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const xml = await documentXmlFrom(await pending);
  expect(docxParagraphWith(xml, "Lampiran - Skenario")).toContain("<w:pageBreakBefore/>");
  const landscape = [...xml.matchAll(/<w:sectPr[\s\S]*?<\/w:sectPr>/g)]
    .find((match) => match[0].includes('w:orient="landscape"'))?.[0];
  expect(landscape).toContain('<w:type w:val="nextPage"/>');
});

test("regression: table lists use Word numbering and independent lists restart at one", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await importDraft(page, {
    ...completeDraft(),
    developmentRows: [
      { id: "list-a", item: richList("bulletList", ["Bullet asli", "Bullet panjang ".repeat(20)]), description: richList("orderedList", ["Daftar pertama satu", "Daftar pertama dua"]) },
      { id: "list-b", item: richText("Item kedua"), description: richList("orderedList", ["Daftar kedua satu", "Daftar kedua dua"]) },
    ],
    appendixScenarios: [{ ...completeDraft().appendixScenarios[0], scenario: {
      type: "doc", content: [{ type: "orderedList", content: [{ type: "listItem", content: [
        { type: "paragraph", content: [{ type: "text", text: "Induk list" }] },
        { type: "paragraph", content: [{ type: "text", text: "Lanjutan item yang sama" }] },
        { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Anak list" }] }] }] },
      ] }] }],
    } }],
  });
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Buat dokumen Word cepat" }).click();
  const download = await pending;
  const xml = await documentXmlFrom(download);
  const numbering = await numberingXmlFrom(download);
  for (const text of ["Bullet asli", "Daftar pertama satu", "Daftar pertama dua", "Daftar kedua satu", "Induk list", "Anak list"]) {
    expect(docxParagraphWith(xml, text)).toContain("<w:numPr>");
  }
  expect(docxParagraphWith(xml, "Lanjutan item yang sama")).not.toContain("<w:numPr>");
  const numberId = (text: string) => docxParagraphWith(xml, text).match(/<w:numId w:val="(\d+)"\/>/)?.[1];
  expect(numberId("Daftar pertama satu")).toBe(numberId("Daftar pertama dua"));
  expect(numberId("Daftar pertama satu")).not.toBe(numberId("Daftar kedua satu"));
  for (const text of ["Daftar pertama satu", "Daftar kedua satu", "Induk list"]) {
    expect(numberingLevelFor(xml, numbering, text)).toContain('<w:start w:val="1"/>');
  }
  expect(numberingLevelFor(xml, numbering, "Anak list")).toContain('<w:numFmt w:val="bullet"/>');
  expect(numbering).toContain('<w:numFmt w:val="bullet"/>');
  expect(numbering).toContain('<w:numFmt w:val="decimal"/>');
  expect(numbering).toContain('<w:start w:val="1"/>');
  expect(docxParagraphWith(xml, "Bullet asli")).not.toContain('>• ');
});

test("Load protects work and live validation follows edits", async ({page}) => {
  await page.goto("/");
  await page.getByRole("button", {name:"Buat dokumen Word cepat"}).click();
  const issue = page.locator('[data-validation-issue-id="projectName"]');
  await expect(issue).toBeVisible();
  const project = page.getByLabel("Nama Project");
  await project.fill("Asli");
  await expect(issue).toHaveCount(0);
  await selectDraftFile(page, {unrelated:true});
  await expect(page.locator("[data-draft-error]")).toBeVisible();
  await expect(project).toHaveValue("Asli");
  await selectDraftFile(page, completeDraft());
  await page.getByRole("dialog").getByText("Batal").click();
  await expect(project).toHaveValue("Asli");
  await selectDraftFile(page, completeDraft());
  await page.getByRole("button",{name:"Ganti draft"}).click();
  await expect(project).toHaveValue(completeDraft().metadata.projectName);
  await page.getByText("Riwayat",{exact:true}).click();
  await page.getByRole("button",{name:/^Asli ·/}).first().click();
  await page.getByRole("button",{name:"Ganti draft"}).click();
  await expect(project).toHaveValue("Asli");
});

test("large JSON uses lightweight editors, supports bulk changes and copying", async ({page}) => {
  await page.goto("/");
  const base = completeDraft();
  await importDraft(page,{...base,appendixScenarios:Array.from({length:100},(_,i)=>({...base.appendixScenarios[0],id:"big-"+i}))});
  await expect(page.locator("[data-scenario-row]")).toHaveCount(100);
  await expect(page.locator("[data-scenario-row] .ProseMirror")).toHaveCount(0);
  await page.locator('[data-field-id="scenario-text-big-0"] button').click();
  await expect(page.locator('[data-field-id="scenario-text-big-0"] .ProseMirror')).toBeFocused();
  await page.locator("[data-appendix-bulk-delete]").click();
  await page.getByRole("checkbox",{name:"Pilih tanggal 1"}).check();
  await page.getByLabel("PIC baru").fill("Tim Baru");
  await page.getByLabel("Tanggal baru").fill("2026-12-23");
  await page.getByText("Terapkan perubahan").click();
  await expect(page.locator('[data-field-id="scenario-pic-big-99"] textarea')).toHaveValue("Tim Baru");
  await page.getByText("Sesuaikan lebar").click();
  await expect.poll(() => page.locator("[data-preview-pane]>div").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  await page.getByText("Duplikat memo").click();
  await page.locator('input[name="appendix"]').uncheck();
  await page.getByText("Buat salinan").click();
  await page.getByRole("button",{name:"Ganti draft"}).click();
  await expect(page.getByLabel("Nama Project")).toHaveValue(/Salinan/);
  await expect(page.locator("[data-scenario-row]")).toHaveCount(1);
});
