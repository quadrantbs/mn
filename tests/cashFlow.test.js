import { test } from "node:test";
import assert from "node:assert/strict";
import { cashFlow, axisLabel } from "../src/cashFlowData.js";

test("cash flow shows at least a year and includes both the current and selected month", () => {
  const empty = cashFlow([], "2026-02", "2026-02");
  assert.equal(empty.count, 12);
  assert.equal(empty.at(0).date, "2025-03");
  assert.equal(empty.at(empty.selectedIndex).date, "2026-02");
  assert.equal(empty.ticks[0], 1_000_000);
  const earlier = cashFlow([], "2021-01", "2026-02");
  assert.equal(earlier.selectedIndex, 0);
  assert.equal(earlier.at(earlier.count - 1).date, "2026-02");
  const later = cashFlow([], "2029-01", "2026-02");
  assert.equal(later.at(0).date, "2026-02");
  assert.equal(later.at(later.selectedIndex).date, "2029-01");
});

test("cash flow sums each month, fills gaps, and fits both series to a shared scale", () => {
  const series = cashFlow(
    [
      { date: "2026-02-12", type: "expense", amount: 50.01 },
      { date: "2024-12-31", type: "income", amount: 600000 },
      { date: "2024-12-13", type: "income", amount: 400000 },
      { date: "2024-12-02", type: "expense", amount: 750000 },
      { date: "2026-02-15", type: "expense", amount: 0.02 },
      { date: "2026-05-01", type: "expense", amount: 1200000 },
    ],
    "2026-02",
    "2026-03"
  );
  assert.equal(series.count, 18);
  assert.deepEqual(series.at(0), { date: "2024-12", income: 1000000, expense: 750000 });
  assert.deepEqual(series.at(1), { date: "2025-01", income: 0, expense: 0 });
  assert.equal(series.at(series.selectedIndex).expense, 50.03);
  assert.deepEqual(series.ticks.map(axisLabel), ["Rp1,2M", "Rp900K", "Rp600K", "Rp300K", "Rp0"]);
});

test("cash flow labels stay distinct for fractional and large rupiah values", () => {
  const ticks = cashFlow(
    [{ date: "2025-03-30", type: "income", amount: 0.01 }],
    "2025-03",
    "2025-03"
  ).ticks;
  assert.equal(new Set(ticks.map(axisLabel)).size, 5);
  assert.equal(axisLabel(1_500_000_000), "Rp1,5B");
  assert.equal(axisLabel(1_000_000_000_000), "Rp1T");
});
