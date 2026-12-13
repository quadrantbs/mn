import { test, expect } from "@playwright/test";
test.use({ serviceWorkers: "block" });

async function receipt(context, partial = false) {
  const fixture = await context.newPage();
  await fixture.setViewportSize({ width: 760, height: 660 });
  await fixture.setContent(
    "<style>body{padding:34px;background:white;color:black;font:32px/1.55 monospace;text-align:center}h2{font-size:46px;margin:10px 0}</style><h2>KOPI NUSANTARA</h2>" +
      (partial
        ? "TOTAL 18000<br>TOTAL 25000"
        : "Jl. Merdeka Bandung<br>13/12/2026 09:45<hr>KOPI SUSU 25000<br>ROTI 15000<hr>SUBTOTAL 40000<br>DISKON 5000<br><b>GRAND TOTAL Rp 35000</b><br>TUNAI 50000<br>KEMBALI 15000")
  );
  const buffer = await fixture.screenshot();
  await fixture.close();
  return { name: "example.png", mimeType: "image/png", buffer };
}
test("camera scan fills the expense and only the reviewed values are saved", async ({
  page,
  context,
  baseURL,
}, info) => {
  test.setTimeout(60000);
  const file = await receipt(context);
  const unexpected = [];
  await page.route(/^https?:/, (route) => {
    const req = route.request();
    if (req.url().startsWith(baseURL) && req.method() === "GET") return route.continue();
    unexpected.push(req.method());
    return route.abort();
  });
  await page.goto("./");
  const btn = (name) => page.getByRole("button", { name, exact: true });
  await btn("Scan receipt").click();
  await expect(page.getByLabel("Camera")).toHaveAttribute("capture", "environment");
  await expect(btn("Save transaction")).toHaveCount(0);
  await page.getByLabel("Camera").setInputFiles(file);
  await expect(page.getByText("Review before saving")).toBeVisible({ timeout: 45000 });
  await page.screenshot({ path: info.outputPath("review.png") });
  await expect(page.locator(".transaction")).toHaveCount(0);
  await expect(page.getByLabel("Amount (IDR)")).toHaveValue("35000");
  await expect(page.getByLabel("Description")).toHaveValue(/kopi nusantara/i);
  await expect(page.locator("dialog select")).toHaveValue("Food & drink");
  await expect(page.getByLabel("Date", { exact: true })).toHaveValue("2026-12-13");
  expect(await page.locator("dialog").evaluate((d) => d.scrollWidth <= d.clientWidth + 1)).toBe(
    true
  );
  await page.getByLabel("Amount (IDR)").fill("35500");
  await btn("Save transaction").click();
  await expect(page.locator(".transaction")).toHaveCount(1);
  await expect(page.locator(".transaction")).toContainText("35.500");
  await page.reload();
  await btn("Transactions").click();
  await page.getByLabel("Period", { exact: true }).selectOption("all");
  await page.locator(".transaction").click();
  await expect(page.getByLabel("Amount (IDR)")).toHaveValue("35500");
  await expect(page.getByAltText("View attached receipt")).toHaveJSProperty("naturalWidth", 760);
  expect(unexpected).toEqual([]);
});
test("gallery scan preserves edits, removing or closing does not write a transaction", async ({
  page,
  context,
}) => {
  test.setTimeout(60000);
  const file = await receipt(context);
  await page.goto("./");
  await page.getByRole("button", { name: "Scan receipt" }).click();
  await page.getByLabel("Gallery").setInputFiles(file);
  const field = page.getByLabel("Description");
  await field.fill("Manual name");
  await expect(page.getByText("Review before saving")).toBeVisible({ timeout: 45000 });
  await expect(field).toHaveValue("Manual name");
  const replacement = await receipt(context, true);
  await page.getByLabel("Gallery").setInputFiles(replacement);
  await expect(page.getByText(/Multiple totals found/)).toBeVisible({ timeout: 25000 });
  await expect(page.getByText("Check amount, date.")).toBeVisible();
  await expect(page.getByLabel("Amount (IDR)")).toHaveValue("");
  await expect(field).toHaveValue("Manual name");
  await page.getByRole("button", { name: "Rp18.000" }).click();
  await expect(page.getByLabel("Amount (IDR)")).toHaveValue("18000");
  await page.getByRole("button", { name: "Remove photo" }).click();
  await expect(page.getByLabel("Amount (IDR)")).toHaveValue("18000");
  await expect(field).toHaveValue("Manual name");
  await page.getByRole("button", { name: "Close" }).click();
  await page.reload();
  await expect(page.locator(".transaction")).toHaveCount(0);
});
