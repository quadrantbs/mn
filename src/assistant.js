import { categories, rupiah, shift, suggest, summarize, validAmount, validDate } from "./ledger.js";

function number(text) {
  const matches = [
    ...text.matchAll(
      /(?:rp\.?\s*)?(\d+(?:[.,]\d+)*)(?:\s*(ribu|rb|k|juta|jt|million|thousand))?\b/gi
    ),
  ];
  const currency = matches.filter((m) => m[2] || /^rp/i.test(m[0]));
  const candidates = currency.length ? currency : matches;
  if (candidates.length !== 1) return;
  const m = candidates[0];
  const unit = m[2] || "";
  const multiplier = /juta|jt|million/i.test(unit) ? 1e6 : unit ? 1000 : 1;
  const n = Number(m[1].replace(/[.,](?=\d{3}(?:\D|$))/g, "").replace(",", "."));
  return { amount: n * multiplier, raw: m[0] };
}

export function localIntent(text, date) {
  const question =
    /\?|\b(berapa|total|rekap|ringkas|sisa|how|summary|balance|spending|pengeluaran|pemasukan)\b/i.test(
      text
    );
  const explicitDate = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  const detail = explicitDate ? text.replace(explicitDate, "") : text;
  const amount = number(detail);
  if (
    !question &&
    amount &&
    /\b(beli|catat|bayar|dapat|gaji|terima|paid|bought|spent|add|salary|income|expense|earned)\b/i.test(
      text
    )
  ) {
    const desc = detail
      .replace(amount.raw, "")
      .replace(
        /^(?:(?:tadi|aku|saya|i|just|catat|add|beli|bayar|paid|bought|terima|dapat)\s+)+/i,
        ""
      )
      .replace(/[.,!]+$/, "")
      .trim();
    return {
      action: "draft",
      date: explicitDate || date,
      amount: amount.amount,
      desc,
      type: /\b(dapat|terima|gaji|salary|earned|income|pemasukan)\b/i.test(text)
        ? "income"
        : "expense",
    };
  }
  if (!question) return { action: "unknown" };
  const period =
    explicitDate ||
    text.match(/\b\d{4}-(?:0[1-9]|1[0-2])\b/)?.[0] ||
    text.match(/\b(?:19|20)\d{2}\b/)?.[0] ||
    (/hari ini|today/i.test(text)
      ? "today"
      : /tahun|year/i.test(text)
        ? "year"
        : /bulan lalu|last month/i.test(text)
          ? "previous"
          : "selected");
  return {
    action: "summary",
    period,
    category:
      suggest(text) ||
      categories.expense.find((c) => text.toLowerCase().includes(c.toLowerCase())) ||
      "",
  };
}

export function resolveIntent(intent, rows, selected, date) {
  const unknown = {
    text: "Try a monthly summary, a category such as makan, or a transaction with an amount.",
  };
  if (intent?.action === "draft") {
    const { amount, desc, type, date: day } = intent;
    if (
      !validAmount(amount) ||
      !validDate(day) ||
      !["expense", "income"].includes(type) ||
      typeof desc !== "string" ||
      !desc.trim()
    )
      return unknown;
    return {
      text: "Review before saving",
      draft: {
        desc: desc.trim(),
        date: day,
        type,
        amount,
        category:
          type === "expense"
            ? suggest(desc) || "Other"
            : /gaji|salary/i.test(desc)
              ? "Salary"
              : "Other",
      },
    };
  }
  if (intent?.action !== "summary") return unknown;
  const period =
    { selected, previous: shift(selected, -1), year: selected.slice(0, 4), today: date }[
      intent.period
    ] ||
    (/^\d{4}(-(0[1-9]|1[0-2]))?$/.test(intent.period) || validDate(intent.period)
      ? intent.period
      : null);
  if (typeof period !== "string") return unknown;
  const requested = String(intent.category || "").trim();
  const category = suggest(requested) || requested;
  const subset = rows.filter(
    (r) =>
      r.date.startsWith(period) &&
      (!category ||
        r.category.toLowerCase() === category.toLowerCase() ||
        r.desc.toLowerCase().includes(category.toLowerCase()))
  );
  const stats = summarize(subset, period);
  const label = [period, category, subset.length + " transactions"].filter(Boolean).join(" · ");
  return {
    text:
      label +
      "\nIncome  " +
      rupiah(stats.income) +
      "\nExpenses  " +
      rupiah(stats.expense) +
      "\nBalance  " +
      rupiah(stats.balance),
  };
}
