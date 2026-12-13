import { validDate, shift, summarize, rupiah } from "./ledger.js";
import { localIntent, resolveIntent } from "./assistant.js";

function change(rows, period) {
  const previous = shift(period, -1);
  const a = summarize(rows, period),
    b = summarize(rows, previous);
  const totals = new Map(a.groups);
  for (const [category, amount] of b.groups)
    totals.set(category, (totals.get(category) || 0) - amount);
  return {
    previous,
    expense: a.expense,
    previousExpense: b.expense,
    changes: [...totals]
      .map(([name, diff]) => ({ name, diff: Number(diff.toFixed(2)) }))
      .sort((a, b) => b.diff - a.diff),
  };
}

const periodPattern = /^\d{4}(-(0[1-9]|1[0-2])(-\d\d)?)?$/;
const names = {
  summary: "Summarize",
  compare: "Compare months",
  entries: "Find transactions",
  draft: "Prepare draft",
};

function deviceStep(message, selected, date, observations, rows) {
  const id =
    /\b(berapa|bulan|pengeluaran|belanja|bandingkan|naik|turun|kenapa|anggaran|sisa|tahun|makan|rekap)\b/i.test(
      message
    );
  if (/\b(budget|anggaran)\b/i.test(message)) {
    if (!observations.length) return { tool: "summary", period: selected };
    const { budget, expense } = observations[0].result;
    if (!budget)
      return {
        tool: "answer",
        text: id ? "Anggaran bulan ini belum ditetapkan." : "No budget set for the selected month.",
      };
    const remaining = budget - expense;
    if (remaining < 0 && observations.length === 1) return { tool: "compare", period: selected };
    const growth = observations[1]?.result.changes.find((c) => c.diff > 0);
    const label =
      remaining < 0
        ? id
          ? "Melebihi anggaran"
          : "Over budget"
        : id
          ? "Sisa anggaran"
          : "Remaining";
    return {
      tool: "answer",
      text:
        selected +
        " · " +
        label +
        " " +
        rupiah(Math.abs(remaining)) +
        (growth
          ? "\n" +
            (id ? "Kenaikan terbesar dari bulan lalu" : "Largest increase since last month") +
            ": " +
            growth.name +
            " +" +
            rupiah(growth.diff)
          : ""),
    };
  }
  const compare = /naik|turun|banding|kenapa|compare|why|increase|decrease/i.test(message);
  if (compare) {
    if (!observations.length) return { tool: "compare", period: selected };
    const { previous, expense, previousExpense, changes } = observations[0].result;
    const diff = expense - previousExpense;
    const main = diff >= 0 ? changes[0] : changes.at(-1);
    if (main && main.diff !== 0 && observations.length === 1)
      return { tool: "entries", category: main.name, period: diff >= 0 ? selected : previous };
    const largest = observations[1]?.result.items.find((r) => r.type === "expense");
    if (id)
      return {
        tool: "answer",
        text:
          previous +
          " → " +
          selected +
          "\n" +
          rupiah(previousExpense) +
          " → " +
          rupiah(expense) +
          "\nSelisih pengeluaran: " +
          rupiah(diff) +
          (main && main.diff !== 0
            ? "\n" +
              (diff >= 0 ? "Kenaikan" : "Penurunan") +
              " terbesar: " +
              main.name +
              " (" +
              rupiah(main.diff) +
              ")"
            : "") +
          (largest
            ? "\nPengeluaran terbesar di kategori ini: " +
              largest.desc +
              " · " +
              rupiah(largest.amount) +
              " pada " +
              largest.date
            : ""),
      };
    return {
      tool: "answer",
      text:
        `${previous} → ${selected}\n${rupiah(previousExpense)} → ${rupiah(
          expense
        )}\nExpense change: ${rupiah(diff)}` +
        (main && main.diff !== 0
          ? "\nLargest movement in that direction: " + main.name + " (" + rupiah(main.diff) + ")"
          : "") +
        (largest
          ? "\nLargest matching expense: " +
            largest.desc +
            " · " +
            rupiah(largest.amount) +
            " on " +
            largest.date
          : ""),
    };
  }
  const intent = localIntent(message, date);
  if (intent.action === "draft") return { ...intent, tool: "draft" };
  if (intent.action === "summary" && !observations.length) {
    const period =
      { today: date, year: selected.slice(0, 4), previous: shift(selected, -1), selected }[
        intent.period
      ] || intent.period;
    return intent.category
      ? { tool: "entries", period, category: intent.category }
      : { tool: "summary", period };
  }
  const summary = resolveIntent(intent, rows, selected, date).text;
  return {
    tool: "answer",
    text: id
      ? summary
          .replace(" transactions", " transaksi")
          .replace("Income  ", "Pemasukan  ")
          .replace("Expenses  ", "Pengeluaran  ")
          .replace("Balance  ", "Saldo  ")
      : summary,
  };
}

export async function runAgent({ message, selected, date, rows, budgets, signal, trace }) {
  const observations = [],
    seen = new Set();
  for (let n = 0; n < 6; n++) {
    signal.throwIfAborted();
    const step = deviceStep(message, selected, date, observations, rows);
    if (step?.tool === "answer" && typeof step.text === "string")
      return { text: step.text.slice(0, 4000) };
    if (!Object.hasOwn(names, step?.tool)) throw Error("Unknown action");
    const { tool, period, category, query } = step;
    if (
      ["entries", "summary", "compare"].includes(tool) &&
      (typeof period !== "string" ||
        !periodPattern.test(period) ||
        (period.length === 10 && !validDate(period)) ||
        (tool === "compare" && period.length !== 7))
    )
      throw Error("Invalid period");
    const key = JSON.stringify([tool, period, category, query]);
    if (seen.has(key)) return { text: "Stopped a repeated step. Please narrow the question." };
    seen.add(key);
    trace([names[tool], period, category].filter((s) => typeof s === "string").join(" · "));
    let result;
    if (tool === "draft") return resolveIntent({ ...step, action: "draft" }, rows, selected, date);
    if (tool === "compare") result = change(rows, period);
    if (tool === "summary")
      result = { ...summarize(rows, period), budget: budgets[period] || null };
    if (tool === "entries") {
      const matches = rows
        .filter(
          (r) =>
            r.date.startsWith(period) &&
            (!category || r.category === category) &&
            (!query || r.desc.toLowerCase().includes(String(query).toLowerCase()))
        )
        .sort((a, b) => b.amount - a.amount);
      result = {
        count: matches.length,
        items: matches.slice(0, 20).map((row) => {
          const { date, amount, desc, category, type } = row;
          return { date, amount, desc: desc.slice(0, 250), category, type };
        }),
      };
    }
    observations.push({ step: { tool, period, category, query }, result });
  }
  return { text: "Stopped at the six-step limit. Try a narrower question." };
}
