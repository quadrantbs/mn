import { test, expect } from "@playwright/test";

test("scroll cash flow with a fixed rupiah axis and open an earlier month", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date("2026-12-15T12:00:00Z"));
  await page.addInitScript(() =>
    localStorage.setItem(
      "rows",
      JSON.stringify([
        { id: "a", date: "2023-01-02", desc: "Lunch", category: "Meals", price: "12500" },
        { id: "b", date: "2026-12-02", desc: "Work", category: "Salary", price: "1000000" },
      ])
    )
  );
  await page.goto("./");
  const chart = page.getByRole("region", { name: "Monthly cash flow" });
  const earlier = page.getByRole("button", { name: "Show earlier months" });
  const later = page.getByRole("button", { name: "Show later months" });
  await expect(chart.locator("button")).toHaveCount(12);
  await page.getByText("Review import").click();
  await page.getByLabel("Type for Work").selectOption("income");
  await page.getByText("Import 2 entries").click();
  await expect(page.locator(".balance strong")).toHaveText("Rp1.000.000");
  const axis = page.locator(".cash-axis");
  await expect(axis.locator("span")).toHaveText(["Rp1M", "Rp750K", "Rp500K", "Rp250K", "Rp0"]);
  await expect(later).toBeDisabled();
  const left = await axis.evaluate((el) => el.getBoundingClientRect().left);
  const initial = await chart.evaluate((el) => el.scrollLeft);
  expect(initial).toBeGreaterThan(0);
  await earlier.click();
  await expect(later).toBeEnabled();
  const distance = await chart.evaluate((el) => el.scrollLeft + el.clientWidth);
  expect(Math.abs(distance - initial)).toBeLessThanOrEqual(2);
  await later.click();
  await expect(later).toBeDisabled();
  await chart.evaluate((el) => (el.scrollLeft = 0));
  await expect(earlier).toBeDisabled();
  expect(await axis.evaluate((el) => el.getBoundingClientRect().left)).toBe(left);
  const january = chart.getByRole("button", {
    name: "January 2023, income Rp0, expenses Rp12.500",
  });
  await january.click();
  await expect(january).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Select month")).toHaveValue("2023-01");
  await expect(page.locator(".transaction")).toContainText("Lunch");
  await expect(page.locator(".balance strong")).toHaveText("−Rp12.500");
  await expect(page.locator(".cash-nav b")).toContainText("2023");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
