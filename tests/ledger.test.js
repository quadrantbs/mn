import { test } from "node:test";
import assert from "node:assert/strict";
import {
  legacyRows,
  summarize,
  suggest,
  shift,
  toCSV,
  filterRows,
  validAmount,
} from "../src/ledger.js";
const old = { id: "abc", category: "Meals", price: "12500", desc: "Breakfast", date: "2024-02-29" };
const row = {
  date: old.date,
  type: "expense",
  amount: 12500,
  category: old.category,
  desc: old.desc,
};
const rows = [
  row,
  { ...row, amount: 0.1 },
  { ...row, amount: 0.2 },
  { ...row, type: "income", category: "Salary", amount: 20000 },
  { ...row, date: "2024-03-01" },
];

test("monthly totals include only selected period and expense categories", () => {
  assert.deepEqual(summarize(rows, "2024-02"), {
    income: 20000,
    expense: 12500.3,
    balance: 7499.7,
    groups: [["Meals", 12500.3]],
  });
  assert.equal(summarize(rows, "2024-03").balance, -12500);
  assert.equal(summarize([], "2024-02").balance, 0);
});
test("calendar navigation crosses year boundaries", () => {
  assert.equal(shift("2026-01", -1), "2025-12");
  assert.equal(shift("2026-12", 1), "2027-01");
});
test("review preserves the original signed value without guessing income", () => {
  const source = JSON.stringify([{ ...old, price: "-12500" }]);
  const result = legacyRows(source);
  assert.deepEqual(result.rows[0], { ...row, id: "legacy:abc", original: "-12500" });
  assert.equal(result.skipped, 0);
});
test("ignore malformed, duplicate or empty rows", () => {
  const result = legacyRows(
    JSON.stringify([
      old,
      old,
      null,
      { ...old, id: "d", date: "2023-02-29" },
      { ...old, id: "e", price: "" },
    ])
  );
  assert.equal(result.rows.length, 1);
  assert.equal(result.skipped, 4);
  assert.throws(() => legacyRows("{}"));
  assert.throws(() => legacyRows("{"));
});
test("reject zero, negative, invalid, oversized and sub-cent amounts", () => {
  for (const n of [0, -50, NaN, Infinity, 1e14, 0.001]) assert(!validAmount(n));
  assert(validAmount(0.29));
});
test("merchant and item rules return editable suggestions, not guesses for unknown text", () => {
  assert.equal(suggest("KOPI SUSU\nTotal 15000"), "Food & drink");
  assert.equal(suggest("Indomaret\nRoti dan teh"), "Groceries");
  assert.equal(suggest("APOTEK MAJU"), "Health");
  assert.equal(suggest("SPBU Pertamina"), "Transport");
  assert.equal(suggest("Rp 12300 Bandung"), "");
});
test("month, search, type and category filters combine", () => {
  assert.equal(
    filterRows(rows, { month: "2024-02", query: " breakFast ", category: "Meals", type: "expense" })
      .length,
    3
  );
  assert.equal(filterRows(rows, { month: "", query: "meals" }).length, 4);
});
test("CSV escapes quotes, multiline cells and spreadsheet formulas, never embeds photos", () => {
  const csv = toCSV([{ ...row, desc: '  =COUNT("a")\nsecond line', photo: "sensitive pixels" }]);
  assert.ok(csv.includes(`"'  =COUNT(""a"")\nsecond line"`));
  assert(!csv.includes("sensitive"));
  assert.ok(csv.endsWith('"Yes"'));
});
