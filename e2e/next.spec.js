import { test, expect } from "@playwright/test";
import { PDFDocument } from "pdf-lib";

test("assistant investigates, drafts and waits for confirmation", async ({ page }) => {
  await page.goto("./");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Assistant").click();
  await button("Beli bensin 50 ribu").click();
  await button("Send question").click();
  await expect(page.locator(".reply").last()).toContainText("Rp50.000");
  await button("Review draft").click();
  await expect(page.getByLabel("Amount (IDR)")).toHaveValue("50000");
  await expect(page.locator(".transaction")).toHaveCount(0);
  await button("Save transaction").click();
  await expect(page.locator(".transaction")).toHaveCount(1);
  await button("Assistant").click();
  await button("Kenapa pengeluaran naik?").click();
  await button("Send question").click();
  await expect(page.locator(".chat-history article").last().locator(".steps li")).toHaveCount(2);
  await expect(page.locator(".reply").last()).toContainText("Transport");
  await expect(page.locator(".reply").last()).toContainText("bensin");
  await button("Close").click();
  await expect(page.locator(".transaction")).toHaveCount(1);
  await button("Device").click();
  await expect(page.getByRole("dialog")).toContainText("never copies local entries");
  await button("Close").click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("PDF and CSV imported locally after review, duplicate and transfer unchecked", async ({
  page,
}) => {
  const pdf = await PDFDocument.create();
  pdf
    .addPage()
    .drawText("01 Des 2026 Kopi -Rp 15.000,00 1.250.000,00", { x: 35, y: 600, size: 12 });
  const buffer = Buffer.from(await pdf.save());
  await page.goto("./");
  await page.getByText("Import statements").click();
  await page.getByLabel("Choose statements").setInputFiles([
    { name: "sample.pdf", mimeType: "application/pdf", buffer },
    {
      name: "sample.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "Tanggal;Keterangan;Debit;Kredit\n01/12/2026;Kopi;15000;\n02/12/2026;Transfer antar kantong;;1000"
      ),
    },
  ]);
  await expect(page.getByText("Possible duplicate", { exact: true })).toBeVisible();
  await expect(page.getByText("Possible internal transfer", { exact: true })).toBeVisible();
  await expect(page.locator(".transaction")).toHaveCount(0);
  await page.getByText("Import selected (1)").click();
  await expect(page.locator(".transaction")).toHaveCount(1);
  await expect(page.locator(".balance strong")).toHaveText("−Rp15.000");
});

test("offline reload after the local server has stopped", async ({ page }) => {
  const { preview } = await import("vite");
  const server = await preview({ base: "/mn/", preview: { host: "127.0.0.1", port: 0 } });
  const root = server.resolvedUrls.local[0];
  try {
    await page.goto(root);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  } finally {
    await server.close();
  }
  await expect(fetch(root)).rejects.toThrow();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await page.getByText("Assistant").click();
  await expect(page.getByRole("dialog")).toContainText("On-device rules");
});
