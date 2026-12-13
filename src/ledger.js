const money = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
export const rupiah = (value) => (value < 0 ? "−" : "") + "Rp" + money.format(Math.abs(value));
export const today = () => {
  const date = new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export function shift(month, offset) {
  const d = new Date(month + "-01T12:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + offset);
  return d.toISOString().slice(0, 7);
}
export function monthLabel(month, short = false) {
  return new Date(month + "-01T12:00:00").toLocaleDateString(
    "en-GB",
    short ? { month: "short" } : { month: "long", year: "numeric" }
  );
}

const rules = [
  [
    "Groceries",
    /\b(indomaret|alfamart|alfamidi|hypermart|supermarket|groceries|pasar|sayur|buah|sembako|grocery|yogya mart)\b/i,
  ],
  [
    "Food & drink",
    /\b(makan|bakso|ayam|nasi|kopi|roti|resto|restoran|restaurant|cafe|coffee|warung|gofood|grabfood|lunch|dinner|breakfast|pizza|bakery|mie|soto|burger|food|minum|teh|kantin)\b/i,
  ],
  [
    "Transport",
    /\b(pertamina|spbu|bensin|bbm|grab|gojek|gocar|goride|kereta|kai|toll?|parkir|ojek|taxi|taksi|mrt|bus|fuel|transit)\b/i,
  ],
  [
    "Health",
    /\b(apotek|apotik|obat|farmasi|pharmacy|hospital|klinik|clinic|dokter|rumah sakit|kimia farma|bpjs)\b/i,
  ],
  [
    "Bills",
    /\b(listrik|pln|telkom|pdam|wifi|internet|pulsa|indihome|rent|sewa|kos|tagihan|electricity)\b/i,
  ],
  ["Shopping", /\b(tokopedia|shopee|lazada|zalora|baju|sepatu|clothes|pakaian|shopping)\b/i],
  ["Leisure", /\b(bioskop|cinema|netflix|spotify|game|film|concert|konser|xxi|cgv)\b/i],
  ["Education", /\b(kursus|sekolah|buku|book|course|school|tuition|kuliah|gramedia)\b/i],
];
export const categories = {
  expense: [...rules.map(([name]) => name), "Other"],
  income: ["Salary", "Freelance", "Business", "Gift", "Other"],
};
export function suggest(text) {
  for (const [name, regex] of rules) if (regex.test(text)) return name;
  return "";
}

export function summarize(rows, month) {
  const groups = new Map();
  let income = 0,
    expense = 0;
  for (const row of rows) {
    if (!row.date.startsWith(month)) continue;
    // Aggregate in hundredths for legacy amounts with fractional rupiah.
    const amount = Math.round(row.amount * 100);
    if (row.type === "income") income += amount;
    else {
      expense += amount;
      groups.set(row.category, (groups.get(row.category) || 0) + amount);
    }
  }
  return {
    income: income / 100,
    expense: expense / 100,
    balance: (income - expense) / 100,
    groups: [...groups].map(([name, n]) => [name, n / 100]).sort((a, b) => b[1] - a[1]),
  };
}

export function filterRows(rows, { month, type, category, query }) {
  const term = query.toLowerCase().trim();
  return rows.filter(
    (row) =>
      row.date.startsWith(month) &&
      (!type || row.type === type) &&
      (!category || row.category === category) &&
      (row.desc + " " + row.category).toLowerCase().includes(term)
  );
}

export function validAmount(n) {
  return Number.isFinite(n) && n > 0 && n <= 9999999999999 && Math.round(n * 100) / 100 === n;
}

export function validDate(date) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const d = new Date(date + "T00:00:00Z");
  return !isNaN(d) && d.toISOString().slice(0, 10) === date;
}

export function legacyRows(raw) {
  const data = JSON.parse(raw);
  if (!Array.isArray(data)) throw Error("Invalid legacy format");
  const seen = new Set(),
    rows = [];
  for (const old of data) {
    if (
      !old ||
      typeof old.id !== "string" ||
      !old.id ||
      seen.has(old.id) ||
      !validDate(old.date) ||
      typeof old.category !== "string" ||
      typeof old.desc !== "string" ||
      !["number", "string"].includes(typeof old.price) ||
      !String(old.price).trim()
    )
      continue;
    const amount = Math.abs(Number(old.price));
    if (!validAmount(amount)) continue;
    seen.add(old.id);
    rows.push({
      id: "legacy:" + old.id,
      date: old.date,
      category: old.category.trim() || "Other",
      desc: old.desc.trim() || old.category.trim() || "Legacy entry",
      amount,
      original: String(old.price),
      type: "expense",
    });
  }
  return { rows, skipped: data.length - rows.length };
}

export function toCSV(rows) {
  function cell(value) {
    let s = String(value);
    if (/^[\s]*[=+@-]|^[\t\r\n]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  }
  return (
    "\uFEFF" +
    [
      ["Date", "Type", "Category", "Description", "Amount (IDR)", "Photo"],
      ...rows.map((r) => [r.date, r.type, r.category, r.desc, r.amount, r.photo ? "Yes" : "No"]),
    ]
      .map((values) => values.map(cell).join(","))
      .join("\r\n")
  );
}
