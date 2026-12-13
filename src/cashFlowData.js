import { rupiah, shift } from "./ledger.js";

const monthIndex = (date) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;

export function cashFlow(rows, selected, current) {
  const totals = new Map();
  let last = selected > current ? selected : current;
  let first = selected < current ? selected : current;
  let peak = 0;
  for (const row of rows) {
    const month = row.date.slice(0, 7);
    if (month < first) first = month;
    if (month > last) last = month;
    const entry = totals.get(month) || { income: 0, expense: 0 };
    // Keep the same hundredth-of-a-rupiah rounding as the monthly summary.
    entry[row.type] += Math.round(row.amount * 100);
    peak = Math.max(peak, entry.income, entry.expense);
    totals.set(month, entry);
  }
  const yearStart = shift(last, -11);
  const start = first < yearStart ? first : yearStart;
  const count = monthIndex(last) - monthIndex(start) + 1;
  // Prefer a quarter of a power of ten for totals such as Rp1M.
  const target = (peak || 100_000_000) / 4;
  const unit = Math.max(1, 10 ** Math.floor(Math.log10(target)));
  const multiple = target > 2 * unit && target <= 2.5 * unit ? 2.5 : Math.ceil(target / unit);
  const step = Math.ceil(multiple * unit) / 100;
  return {
    count,
    selectedIndex: monthIndex(selected) - monthIndex(start),
    ticks: [4, 3, 2, 1, 0].map((n) => n * step),
    at(index) {
      const date = shift(start, index);
      const entry = totals.get(date);
      return { date, income: (entry?.income || 0) / 100, expense: (entry?.expense || 0) / 100 };
    },
  };
}

export function axisLabel(value) {
  for (const [unit, suffix] of [
    [1e12, "T"],
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "K"],
  ]) {
    if (value >= unit) return rupiah(value / unit) + suffix;
  }
  return rupiah(value);
}
