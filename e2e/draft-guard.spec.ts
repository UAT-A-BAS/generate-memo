import { expect, test, type Page } from "@playwright/test";

const AUTOSAVE_KEY = "memo-builder-fresh:autosave-v1";

async function beforeUnloadPrevented(page: Page) {
  return page.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
}

async function storedProjectName(page: Page) {
  return page.evaluate((key) => {
    const raw = window.localStorage.getItem(sessionStorage.getItem("memo-builder-fresh:last-slot") || key);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as { draft?: { metadata?: { projectName?: string } } };
      return parsed.draft?.metadata?.projectName ?? null;
    } catch {
      return null;
    }
  }, AUTOSAVE_KEY);
}

test("blank draft closes without a confirmation and without autosave", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await expect(page.getByLabel("Nama Project")).toHaveValue("");

  await expect.poll(() => beforeUnloadPrevented(page)).toBe(false);
  await expect(page.getByText("Belum dibagikan", { exact: true })).toHaveCount(0);
  await expect.poll(() => storedProjectName(page)).toBeNull();
});

test("filled field warns on tab close and is autosaved immediately", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await page.getByLabel("Nama Project").fill("Draft Sementara");

  await expect(page.getByText("Belum dibagikan", { exact: true })).toBeVisible();
  await expect.poll(() => beforeUnloadPrevented(page)).toBe(true);
  await expect.poll(() => storedProjectName(page)).toBe("Draft Sementara");
});

test("filled then cleared field stops warning again", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const projectName = page.getByLabel("Nama Project");
  await projectName.fill("Draft Sementara");
  await expect.poll(() => beforeUnloadPrevented(page)).toBe(true);

  await projectName.fill("");
  await expect.poll(() => beforeUnloadPrevented(page)).toBe(false);
  await expect(page.getByText("Belum dibagikan", { exact: true })).toHaveCount(0);
});

test("starting fresh after reload clears this tab’s autosave", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await page.getByLabel("Nama Project").fill("Draft Sementara");
  await expect.poll(() => storedProjectName(page)).toBe("Draft Sementara");

  await page.reload();

  const recoveryDialog = page.getByRole("dialog", { name: "Draft tersimpan ditemukan" });
  await expect(recoveryDialog).toBeVisible();
  await recoveryDialog.getByRole("button", { name: "Mulai baru" }).click();

  await expect(page.getByLabel("Nama Project")).toHaveValue("");
  await expect.poll(() => storedProjectName(page)).toBeNull();
  await expect.poll(() => beforeUnloadPrevented(page)).toBe(false);
});

test("reset asks for confirmation only when the draft has content", async ({ page }) => {
  await page.goto("http://localhost:3002");
  const resetButton = page.getByRole("button", { name: "Reset", exact: true });

  await resetButton.click();
  await expect(page.getByRole("dialog", { name: "Reset draft?" })).toHaveCount(0);

  await page.getByLabel("Nama Project").fill("Draft Sementara");
  await resetButton.click();
  const resetDialog = page.getByRole("dialog", { name: "Reset draft?" });
  await expect(resetDialog).toBeVisible();

  await resetDialog.getByRole("button", { name: "Batal" }).click();
  await expect(page.getByLabel("Nama Project")).toHaveValue("Draft Sementara");

  await resetButton.click();
  await resetDialog.getByRole("button", { name: "Reset draft" }).click();

  await expect(resetDialog).toHaveCount(0);
  await expect(page.getByLabel("Nama Project")).toHaveValue("");
  await expect.poll(() => storedProjectName(page)).toBeNull();
});

test("starting collaboration disables the tab-close warning", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await page.getByLabel("Nama Project").fill("Draft Sementara");
  await expect.poll(() => beforeUnloadPrevented(page)).toBe(true);

  await page.getByRole("button", { name: "Start Collab" }).click();
  const identityDialog = page.getByRole("dialog", { name: "Isi nama kolaborator" });
  await identityDialog.getByLabel("Nama *").fill("Maker Collab");
  await identityDialog.getByRole("button", { name: "Lanjut" }).click();
  await expect(page.getByRole("button", { name: "Restart Collab" })).toBeVisible();

  await expect(page.getByText("Belum dibagikan", { exact: true })).toHaveCount(0);
  await expect.poll(() => beforeUnloadPrevented(page)).toBe(false);
});

test("blank tabs and room links leave a personal backup intact", async ({ page, context }) => {
  await page.goto("/");
  const second = await context.newPage();
  await second.goto("/");
  await second.locator(".ProseMirror").first().waitFor();
  await page.getByLabel("Nama Project").fill("Draft A");
  await expect.poll(() => storedProjectName(page)).toBe("Draft A");
  await second.close();
  const room = await context.newPage();
  await room.goto("/?room=local-test");
  await expect(room.getByRole("dialog")).toBeVisible();
  await room.waitForTimeout(850);
  await expect.poll(() => storedProjectName(page)).toBe("Draft A");
  await room.close();
  await page.reload();
  await page.getByRole("button", {name:"Pulihkan draft"}).click();
  await expect(page.getByLabel("Nama Project")).toHaveValue("Draft A");
});
