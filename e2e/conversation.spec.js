import { test, expect } from "@playwright/test";
test("one chat remembers, compacts, switches, searches and deletes sessions on device", async ({
  page,
  baseURL,
}) => {
  const sent = [];
  await page.context().route("**/*", (route) => {
    if (route.request().url().startsWith(baseURL)) return route.continue();
    sent.push(route.request().method());
    return route.abort();
  });
  await page.goto("./");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const input = page.getByLabel("Ask the assistant");
  const ask = async (message) => {
    await input.fill(message);
    await button("Send question").click();
    await expect(input).toHaveValue("");
  };
  await button("Assistant").click();
  await expect(button("My ledger")).toHaveCount(0);
  await expect(button("General chat")).toHaveCount(0);
  await ask("Tadi aku beli kopi 25 ribu sama bensin 50 ribu");
  await expect(button("Review draft")).toHaveCount(2);
  await button("Review draft").first().click();
  await expect(page.getByLabel("Amount (IDR)")).toHaveValue("25000");
  await button("Save transaction").click();
  await expect(page.locator(".transaction")).toHaveCount(1);
  await button("Assistant").click();
  await expect(button("Review draft")).toHaveCount(1);
  await ask("Cari kopi");
  await ask("Kalau bulan lalu?");
  await ask("Bulan ini?");
  await ask("Ringkas riwayat chat");
  await expect(page.getByText(/First 5 exchanges summarized/)).toBeVisible();
  await expect(page.locator(".bubble")).toHaveCount(5);
  await button("New chat").click();
  await ask("Cari riwayat chat kopi");
  await expect(page.locator(".reply")).toContainText("Tidak ada pesan");
  await page.reload();
  await button("Assistant").click();
  await expect(page.locator(".bubble")).toHaveCount(1);
  await button("Chats").click();
  await page.getByLabel("Search chats").fill("bensin");
  await page.getByRole("button", { name: /^Tadi aku beli/ }).click();
  await expect(page.locator(".bubble")).toHaveCount(5);
  await expect(button("Review draft")).toHaveCount(1);
  await ask("Cari riwayat chat bensin");
  await expect(page.locator(".reply").last()).toContainText("bensin");
  await input.fill("Nama saya Sri");
  await expect(page.getByRole("alert")).toContainText("Nothing was sent");
  await expect(button("Send question")).toBeDisabled();
  expect(await page.locator("dialog").evaluate((d) => d.scrollWidth <= d.clientWidth + 1)).toBe(
    true
  );
  await button("Chats").click();
  await page.getByRole("button", { name: /^Delete chat Tadi/ }).click();
  await button("Delete").click();
  await expect(page.locator(".chat-item")).toHaveCount(1);
  await page.reload();
  await button("Assistant").click();
  await expect(page.locator(".bubble")).toHaveCount(1);
  expect(sent).toEqual([]);
});
test("monthly reminder requires explicit confirmation and stays on the device", async ({
  page,
}) => {
  await page.goto("./");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Assistant").click();
  await page
    .getByLabel("Ask the assistant")
    .fill("Ingatkan aku bayar listrik setiap tanggal 20 jam 19.30");
  await button("Send question").click();
  await button("Review reminder").click();
  await expect(page.getByLabel("Reminder", { exact: true })).toHaveValue("bayar listrik");
  await button("Close").click();
  await button("Notifications").click();
  await expect(page.getByLabel(/Monthly reminder/)).not.toBeChecked();
  await button("Close").click();
  await button("Assistant").click();
  await button("Review reminder").click();
  await button("Save notifications").click();
  await page.reload();
  await button("Notifications").click();
  await expect(page.getByLabel("Day of month")).toHaveValue("20");
  await expect(page.getByLabel("Reminder time")).toHaveValue("19:30");
});
