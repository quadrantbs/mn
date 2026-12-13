import { suggest, validAmount } from "./ledger.js";
import { amountOf, dateOf } from "./statements.js";

// Prefer an explicitly payable amount. Never infer it from the largest number:
// cash tendered, change, loyalty points and receipt IDs can all be larger.
const labels = [
  /^(?:grand\s*t[o0]tal|t[o0]tal\s*(?:akhir|tagihan|pembayaran|yang harus dibayar|harus dibayar|dibayar|bayar|due|bersih|net)|amount due|net total|jumlah (?:bayar|tagihan)|tagihan akhir)\b/i,
  /^(?:t[o0]tal|ttl)(?:\s+(?:belanja|transaksi|keseluruhan|pembelian|amount|idr))?\b/i,
  /^(?:total harga|jumlah belanja|jumlah|amount)\b/i,
];
const strip = (s) => s.replace(/^[\s:*#=|~_·•]+|[\s:*#=|~_·•]+$/g, "");
function price(raw) {
  const value = strip(raw)
    .replace(/^(?:rp\.?|idr)\s*/i, "")
    .replace(/(?:[.,]-|,-|\s*(?:idr|rp))$/i, "")
    .replace(/(\d)\s+(?=\d{3}(?:\D|$))/g, "$1")
    .replace(/([.,])\s+(?=\d)/g, "$1");
  if (!/^\d[\d.,]*$/.test(value)) return null;
  const n = amountOf(value);
  return validAmount(n) && n >= 100 ? n : null;
}
function totals(lines) {
  const candidates = [];
  for (const [i, line] of lines.entries()) {
    for (const [rank, label] of labels.entries()) {
      const match = line.match(label);
      if (!match) continue;
      const tail = strip(line.slice(match[0].length));
      const raw = /^(?:rp\.?|idr)?$/i.test(tail) ? lines[i + 1] || "" : tail;
      const amount = price(raw);
      if (amount !== null) {
        candidates.push({ rank, amount });
        break;
      }
    }
  }
  const rank = Math.min(...candidates.map((item) => item.rank));
  return [...new Set(candidates.filter((item) => item.rank === rank).map((item) => item.amount))];
}

function receiptDate(lines) {
  const found = new Set();
  for (const line of lines) {
    if (
      /\b(?:expired?|exp|expiry|berlaku|promo|valid until|kadalu(?:w)?arsa|jatuh tempo|due date)\b/i.test(
        line
      )
    )
      continue;
    const dates = line.matchAll(
      /\b(?:(20\d\d)[./-](\d{1,2})[./-](\d{1,2})|(\d{1,2})[./ -]+(\d{1,2}|[a-z]{3,9})[./ -]+(20\d\d|\d\d))\b/gi
    );
    for (const [raw, year, month, day, d, m, y] of dates) {
      // Dot-separated short dates can also be till timestamps (10.05.20).
      if (/^\d{1,2}\.\d\d\.\d\d$/.test(raw) && !/\b(?:tgl|tanggal|date)\b/i.test(line)) continue;
      const normalized = year
        ? day + "-" + month + "-" + year
        : d + "-" + m + "-" + (y.length === 2 ? "20" + y : y);
      const value = dateOf(normalized);
      if (value) found.add(value);
    }
  }
  return found.size === 1 ? [...found][0] : "";
}

const notMerchant =
  /^(?:jl\.?|jalan|jln|alamat|komp|telp|phone|email|wa|www|https?|no|npwp|nik|id|nomor|invoice|receipt|struk|nota|bukti|sales|tanggal|tgl|date|jam|time|kasir|cashier|operator|customer|pelanggan|member|order|meja|kode|diskon|tax|ppn|pajak|harga|item|qty|jumlah|sub\s*total|total|grand\s*total|payment|tunai|cash|debit|qris|bayar|kembali|terima kasih|thank you|selamat datang|welcome|bank|transaksi)\b/i;
function merchant(lines) {
  for (const line of lines.slice(0, 6)) {
    const name = line.replace(/^(?:merchant|nama toko|store)\s*[:=]\s*/i, "").trim();
    if (!name || name.length > 80) continue;
    if (/^(?:sub\s*total|total|grand\s*total|qty|item|harga)\b/i.test(name)) break;
    if (
      notMerchant.test(name) ||
      !/[a-z]{3}/i.test(name) ||
      /@|https?:|\d{4}|\d[:/.-]\d|\bRp\.?\s*\d/i.test(name)
    )
      continue;
    if (!/^[\p{L}]/u.test(name)) continue;
    return name;
  }
  return "";
}

export function receiptFields(text) {
  const lines = text
    .normalize("NFKC")
    .split(/\r?\n/)
    .map((s) => strip(s.replace(/\s+/g, " ")))
    .filter(Boolean);
  const choices = totals(lines);
  const desc = merchant(lines);
  return {
    amount: choices.length === 1 ? choices[0] : null,
    choices: choices.length > 1 ? choices : [],
    desc,
    date: receiptDate(lines),
    category: suggest(desc) || suggest(lines.join(" ")),
  };
}
