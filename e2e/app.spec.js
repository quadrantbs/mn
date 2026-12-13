import { test, expect } from "@playwright/test";

test("local receipt suggestion, correction, persistence and deletion", async ({
  page,
  context,
  baseURL,
}) => {
  const fixture = await context.newPage();
  await fixture.setViewportSize({ width: 720, height: 550 });
  await fixture.setContent(
    "<style>body{padding:40px;font:32px/1.6 monospace;text-align:center}</style><h2>KOPI NUSANTARA</h2>RESTORAN BANDUNG<hr/>KOPI SUSU 25000<br/>ROTI 15000<hr/>TOTAL Rp 40000"
  );
  const buffer = await fixture.screenshot();
  await fixture.close();
  const unexpected = [];
  context.on("request", (r) => {
    if (r.url().startsWith("http") && (!r.url().startsWith(baseURL) || r.method() !== "GET"))
      unexpected.push(r.url());
  });
  await page.goto("./");
  await page.locator(".add").click();
  await page.getByLabel("Amount (IDR)").fill("40000");
  await page.getByLabel("Description").fill("Bandung");
  await expect(page.getByLabel("Camera")).toHaveAttribute("capture", "environment");
  await page
    .getByLabel("Gallery")
    .setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer });
  await expect(page.getByText("Receipt suggests Food & drink")).toBeVisible({ timeout: 20000 });
  await page.locator("dialog select").selectOption("Shopping");
  await page.getByText("Save transaction").click();
  await expect(page.locator(".transaction")).toHaveCount(1);
  await page.reload();
  await page.locator(".transaction").click();
  await expect(page.locator("dialog select")).toHaveValue("Shopping");
  await expect(page.getByAltText("View attached receipt")).toHaveJSProperty("naturalWidth", 720);
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByText("Confirm delete").click();
  await expect(page.locator(".transaction")).toHaveCount(0);
  expect(unexpected).toEqual([]);
});

test("review legacy types, keep original rows, filter and export", async ({ page }) => {
  const legacy = JSON.stringify([
    { id: "1", date: "2026-01-02", category: "Salary", desc: "Work", price: "50000" },
    { id: "2", date: "2026-01-03", category: "Meals", desc: "Lunch", price: "12500" },
  ]);
  await page.addInitScript((value) => {
    if (!localStorage.getItem("rows")) localStorage.setItem("rows", value);
  }, legacy);
  await page.goto("./");
  await page.getByText("Review import").click();
  await page.getByLabel("Type for Work").selectOption("income");
  await page.getByText("Import 2 entries").click();
  await expect(page.locator(".balance strong")).toHaveText("Rp37.500");
  await page.getByText("Set budget").click();
  await page.getByLabel("Amount (IDR)").fill("10000");
  await page.getByText("Save budget").click();
  await expect(page.getByText("Over budget")).toBeVisible();
  await page.reload();
  await page.getByText("Transactions", { exact: true }).click();
  await page.getByLabel("Period").selectOption("all");
  await expect(page.locator(".transaction")).toHaveCount(2);
  await page.getByLabel("Search transactions").fill("lunch");
  await expect(page.locator(".transaction")).toHaveCount(1);
  const download = page.waitForEvent("download");
  await page.getByText("Export CSV").click();
  const stream = await (await download).createReadStream();
  let csv = "";
  for await (const chunk of stream) csv += chunk.toString();
  expect(csv).toContain("Lunch");
  expect(csv).not.toContain("Work");
  expect(await page.evaluate(() => localStorage.getItem("rows"))).toEqual(legacy);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
