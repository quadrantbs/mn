// Client and Edge use the same conservative policy. This is a backstop,
// not a guarantee that arbitrary free text is anonymous.
export function restrictedText(text) {
  if (typeof text !== "string" || !text.trim() || text.length > 2000) return true;
  const t = text
    .normalize("NFKC")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/gu, "")
    .replace(/\s+/gu, " ")
    .toLowerCase();
  return [
    /\b(?:uangku|uang saya|uang aku|uang gue|my money|my account|my loan|my rent|my bills|my health|tabunganku|tagihanku|utangku|hutangku|pinjamanku)\b/,
    /@|https?:|www\.|data:|base64|[\w-]{30,}/,
    /\b(?:otp|pin|password|passphrase|token|secret|api[ _-]?key|cvv|cvc|iban|swift|rekening|norek|nik|ktp|npwp|passport|paspor|alamat|alamatku|address|telp|ponsel|wa|whatsapp|nomor hp|nomor telepon|phone|birthdate|lahir|ssn|account number|card number)\b/,
    /\b(?:nama(?:ku)? (?:saya|aku|adalah)|namaku|nama saya|my name|i live|i am called|saya tinggal|aku tinggal|jl\.|jalan |my email|email saya|saya bernama|aku bernama|namanya)\b/,
    /(?:\d[\s()+.,/-]*){6,}|(?:rp\.?|idr|usd|eur|[$€£])\s*\d|\d[\d.,]*\s*(?:k|rb|ribu|jt|juta|miliar|rupiah|dollars?)\b/,
    /\b(?:transaksi(?:ku)?|pengeluaran(?:ku)?|pemasukan(?:ku)?|saldo(?:ku)?|mutasi|struk|nota|gajiku|tabunganku|anggaranku|ledger|receipt|statement|my (?:bank|card|budget|salary|income|savings|expenses|finances|spending|transactions|balance|debt)|remind me|ingatkan|ingetin|catat(?:kan)?|rekap|paycheck)\b/,
    /\b(?:gaji|tagihan|anggaran|utang|hutang|tabungan|pinjaman|bank|kartu|investasi|aset|kredit|kesehatan|penyakit|diagnosa|diagnosis|obat)\s+(?:aku|saya|gue|ku)\b/,
    /\b(?:aku|saya|gue|i)\s+(?:(?:baru|tadi|sudah|punya|have|just|am)\s+)*(?:bayar|beli|transfer|dapat|terima|gaji|hutang|utang|sakit|diagnosed|spent|earn|paid|bought|owe)\b/,
    /(?:\b(?:kopi|bensin|beli|bayar|gaji|kirim|transfer|pajak|hutang|utang|sewa|cicilan|budget|ngopi|paid|spent|salary|income|loan|payment|anggaran)\b.*\d|\d.*\b(?:debit|kredit|debt|credit|fee)\b)/,
  ].some((pattern) => pattern.test(t));
}
function validPair(pair) {
  return (
    pair &&
    typeof pair === "object" &&
    Object.keys(pair).length === 2 &&
    !restrictedText(pair.question) &&
    pair.question.length <= 500 &&
    !restrictedText(pair.answer)
  );
}
export function validChat(input) {
  return (
    input?.mode === "general" &&
    input.consent === true &&
    Object.keys(input).length === 4 &&
    !restrictedText(input.message) &&
    input.message.length <= 500 &&
    Array.isArray(input.history) &&
    input.history.length <= 3 &&
    input.history.every(validPair)
  );
}
export function generalPayload(message, history = []) {
  const input = {
    mode: "general",
    consent: true,
    message,
    history: history.slice(-3).map(({ question, answer }) => ({ question, answer })),
  };
  if (!validChat(input)) throw Error("private");
  return input;
}
