import Papa from "papaparse";
import { validAmount, validDate, suggest } from "./ledger.js";

export function dateOf(value) {
  const raw = value.trim();
  if (validDate(raw)) return raw;
  const m = raw.match(/^(\d{1,2})[-/ .]([a-zA-Z]+|\d{1,2})[-/ .](\d{4})$/);
  if (!m) return "";
  const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
  const short = m[2].toLowerCase().slice(0, 3);
  const token = { mei: "may", agu: "aug", ags: "aug", okt: "oct", des: "dec" }[short] || short;
  const month = Number(token) || months.indexOf(token) + 1;
  const result = m[3] + "-" + String(month).padStart(2, "0") + "-" + m[1].padStart(2, "0");
  return validDate(result) ? result : "";
}
export function amountOf(value) {
  const text = String(value ?? "").replace(/(IDR|Rp|\s)/gi, "");
  if (!/^[+−-]?[\d.,]+$/.test(text)) return NaN;
  const clean = text.replace(/^[+−-]/, "");
  if (!/^\d+(?:[.,]\d{3})*(?:[.,]\d{1,2})?$/.test(clean)) return NaN;
  return Number(clean.replace(/[.,](?=\d{3}(?:[.,]|$))/g, "").replace(",", "."));
}
function entry(date, desc, amount, type) {
  if (!date || !desc.trim() || desc.trim().length > 1000 || !validAmount(amount) || !type)
    return null;
  return {
    date,
    desc: desc.trim(),
    amount,
    type,
    category: type === "expense" ? suggest(desc) || "Other" : "Other",
  };
}

const headers = {
  date: /^(date|tanggal|tgl|posting date|tanggal pembukuan|tgl transaksi|tanggal transaksi|transaction date|transaction time|waktu transaksi|date time|value date|datetime|waktu)$/,
  desc: /^(description|deskripsi|keterangan|uraian|catatan|transaksi|remark|remarks|detail|transaction details?|merchant|notes?|memo|rincian|berita|nama merchant|detail transaksi|narrative|transaction description|nama transaksi)$/,
  debit:
    /^(debit|debet|dr|db|withdrawals?|outflow|uang keluar|dana keluar|pengeluaran|keluar|mutasi debet|debit amount)$/,
  credit:
    /^(credit|kredit|cr|deposits?|inflow|uang masuk|dana masuk|pemasukan|masuk|mutasi kredit|credit amount)$/,
  amount:
    /^(nominal|amount|jumlah|nilai|mutasi|transaction amount|nominal transaksi|jumlah transaksi|nilai transaksi|total)$/,
  type: /^(type|jenis|tipe|jenis transaksi|transaction type|d c|db cr|dr cr|debit credit|tipe transaksi|direction|indikator)$/,
};
const str = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? "").trim());
const norm = (v) =>
  str(v)
    .toLowerCase()
    .replace(/\b(idr|rp)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
export function sheetTable(name, rows, header) {
  if (!rows.length || rows.length > 50000 || rows.some((row) => row.length > 250))
    throw Error("Invalid sheet size");
  const match = (row) =>
    Object.fromEntries(
      Object.entries(headers).map(([key, pattern]) => [
        key,
        row.findIndex((v) => pattern.test(norm(v))),
      ])
    );
  if (header === undefined) {
    let score = -1;
    rows.slice(0, 50).forEach((r, i) => {
      const n = Object.values(match(r)).filter((x) => x >= 0).length;
      if (n > score) {
        header = i;
        score = n;
      }
    });
  }
  return { name, rows, header, map: match(rows[header]), order: "DMY" };
}
export function csvTable(text, name = "CSV") {
  const raw = text.replace(/^\uFEFF/, "").trim();
  const candidates = [",", ";", "\t", "|"].map((delimiter) => {
    const res = Papa.parse(raw, { delimiter, skipEmptyLines: "greedy", preview: 50 });
    const width = res.data.reduce((n, r) => Math.max(n, r.length), 0);
    const score = res.data.reduce(
      (n, r) =>
        Math.max(n, r.filter((c) => Object.values(headers).some((h) => h.test(norm(c)))).length),
      0
    );
    return { delimiter, score: score * 1000 + Math.min(250, width) };
  });
  const { delimiter } = candidates.sort((a, b) => b.score - a.score)[0];
  const parsed = Papa.parse(raw, { delimiter, skipEmptyLines: "greedy" });
  if (parsed.errors.length) throw Error("Invalid CSV");
  return sheetTable(name, parsed.data);
}
export function mappingError({ map }) {
  if (map.date < 0 || map.desc < 0) return "Choose the date and description columns.";
  if (map.amount < 0 && map.credit < 0 && map.debit < 0)
    return "Choose the amount or debit and credit columns.";
  if (map.amount >= 0 && (map.credit >= 0 || map.debit >= 0))
    return "Use either an amount column or separate debit and credit columns.";
  const used = Object.values(map).filter((v) => v >= 0);
  if (new Set(used).size !== used.length) return "Choose a different column for each field.";
  return "";
}
function direction(tag) {
  const value = norm(tag);
  if (
    /^(d|out|payment|purchase|withdrawal|debit|expense|keluar|pengeluaran|db|dr|debet|pembayaran|uang keluar)$/.test(
      value
    )
  )
    return "expense";
  if (
    /^(c|in|deposit|top up|topup|credit|kredit|income|masuk|pemasukan|cr|uang masuk)$/.test(value)
  )
    return "income";
  return "";
}
export function mappedRows(table) {
  if (mappingError(table)) return [];
  const { map, header, rows, order } = table;
  return rows
    .slice(header + 1)
    .filter((r) => r.some((v) => str(v)))
    .map((r) => {
      const get = (key) => str(r[map[key]]);
      let raw = get("date").replace(/[T ]\d{1,2}:\d\d.*$/, "");
      if (order === "MDY") raw = raw.replace(/^(\d\d?)[/.-](\d\d?)[/.-](\d{4})$/, "$2/$1/$3");
      const date = dateOf(raw),
        desc = get("desc");
      if (!desc || desc.length > 1000) return null;
      const tag = direction(get("type"));
      if (map.amount < 0) {
        const val = (key) => (/^(?:-|—)?$/.test(get(key)) ? 0 : amountOf(get(key)));
        const d = val("debit"),
          c = val("credit");
        if (!Number.isFinite(d + c) || !!d === !!c) return null;
        const type = d ? "expense" : "income";
        if (tag && tag !== type) return null;
        return entry(date, desc, d || c, type);
      }
      const v = get("amount"),
        marker = v.match(/\s*(DB|DR|CR)$/i)?.[1];
      const n = marker ? v.slice(0, -2).trim() : v;
      const parens = /^\(.+\)$/.test(n);
      const signed = parens || /[-−]/.test(n) ? "expense" : n.includes("+") ? "income" : "";
      const types = new Set([tag, direction(marker), signed].filter(Boolean));
      if (types.size !== 1) return null;
      return entry(date, desc, amountOf(parens ? n.slice(1, -1) : n), [...types][0]);
    });
}
export const csvRows = (text) => mappedRows(csvTable(text));
export async function fileTables(file) {
  if (file.size > 20 * 1024 * 1024) throw Error("File exceeds 20 MB");
  if (/\.csv$/i.test(file.name)) return [csvTable(await file.text(), file.name)];
  if (/\.xlsx$/i.test(file.name)) {
    const bytes = await file.arrayBuffer();
    const { unzipSync } = await import("fflate");
    let total = 0;
    unzipSync(new Uint8Array(bytes), {
      filter: (f) => {
        total += f.originalSize;
        if (total > 64 * 1024 * 1024) throw Error("Workbook too large");
        return false;
      },
    });
    const { default: readBook } = await import("read-excel-file/browser");
    const book = await readBook(bytes);
    return book
      .filter((s) => s.data.length > 1)
      .map((s) => sheetTable(file.name + " · " + s.sheet, s.data));
  }
  return [{ name: file.name, entries: await parseStatement(file) }];
}
// Require a signed amount or a debit/credit marker. Never infer a
// transaction amount from an unsigned balance column.
export function statementRows(lines) {
  const rows = [];
  for (const line of lines) {
    const m = line
      .trim()
      .match(/^(\d{4}-\d\d-\d\d|\d{1,2}[-/ .](?:[A-Za-z]+|\d{1,2})[-/ .]\d{4})\s+(.+)$/);
    if (!m) continue;
    const matches = [
      ...m[2].matchAll(
        /(?:^|\s)(?:Rp\s*|IDR\s*)?([+−-])\s*(?:Rp\s*|IDR\s*)?(\d+(?:[.,]\d+)*)(?=\s|$)/gi
      ),
    ];
    if (!matches.length) {
      const tagged = m[2].match(
        /^(.+?)\s+(?:(DB|DR|CR)\s+)?(?:Rp\s*|IDR\s*)?(\d+(?:[.,]\d+)*)(?:\s+(DB|DR|CR))?(?:\s+(?:Rp\s*|IDR\s*)?[\d.,]+)?$/i
      );
      if (tagged && !!tagged[2] !== !!tagged[4]) {
        rows.push(
          entry(dateOf(m[1]), tagged[1], amountOf(tagged[3]), direction(tagged[2] || tagged[4]))
        );
        continue;
      }
    }
    if (matches.length !== 1) {
      rows.push(null);
      continue;
    }
    const found = matches[0];
    const desc = m[2].slice(0, found.index).replace(/^\d\d:\d\d(?::\d\d)?\s+/, "");
    rows.push(
      entry(dateOf(m[1]), desc, amountOf(found[2]), found[1] === "+" ? "income" : "expense")
    );
  }
  return rows;
}

export async function parseStatement(file) {
  if (file.size > 20 * 1024 * 1024) throw Error("File exceeds 20 MB");
  if (/\.csv$/i.test(file.name)) return csvRows(await file.text());
  if (!/\.pdf$/i.test(file.name)) throw Error("Choose PDF or CSV");
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdf.GlobalWorkerOptions.workerSrc = (
    await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")
  ).default;
  const task = pdf.getDocument({
    data: await file.arrayBuffer(),
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
  });
  const rows = [];
  try {
    const doc = await task.promise;
    for (let pageNo = 1; pageNo <= doc.numPages; pageNo++) {
      const page = await doc.getPage(pageNo);
      const { items } = await page.getTextContent();
      const lines = [];
      for (const item of items
        .filter((i) => i.str?.trim())
        .sort((a, b) => b.transform[5] - a.transform[5])) {
        const y = item.transform[5];
        if (!lines.length || Math.abs(lines.at(-1).y - y) > 3) lines.push({ y, items: [] });
        lines.at(-1).items.push(item);
      }
      rows.push(
        ...statementRows(
          lines.map((l) =>
            l.items
              .sort((a, b) => a.transform[4] - b.transform[4])
              .map((i) => i.str.trim())
              .join(" ")
          )
        )
      );
      page.cleanup();
    }
    return rows;
  } finally {
    await task.destroy();
  }
}

export function previewRows(items, existing) {
  const key = (r) =>
    [r.date, r.type, r.amount, r.desc.toLowerCase().replace(/\s+/g, " ").trim()].join("|");
  const seen = new Set(existing.map(key));
  return items.map((row) => {
    const duplicate = seen.has(key(row));
    seen.add(key(row));
    const internal =
      /antar[ -]?(kantong|pocket)|between pockets|pindah (dana|uang)|move money|transfer (ke|dari|to|from) (kantong|pocket)/i.test(
        row.desc
      );
    const reason = duplicate ? "Possible duplicate" : internal ? "Possible internal transfer" : "";
    return { row, reason, include: !reason };
  });
}
