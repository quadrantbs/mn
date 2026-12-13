import test from "node:test";
import assert from "node:assert/strict";
import { receiptFields } from "../src/receiptFields.js";

test("Indonesian receipt prefers final payable total to subtotal, tax, cash and change", () => {
  const r = receiptFields(
    "KOPI NUSANTARA\nJl. Merdeka No 4\n13/12/2026 12:30\nSUB TOTAL 40.000\nDISKON 5.000\nGRAND TOTAL Rp. 35.000,00\nTUNAI 50.000\nKEMBALI 15.000"
  );
  assert.deepEqual(r, {
    amount: 35000,
    date: "2026-12-13",
    desc: "KOPI NUSANTARA",
    category: "Food & drink",
    choices: [],
  });
});
test("parse currency formats and split labels without choosing a cash or item count", () => {
  for (const [line, expected] of [
    ["Total belanja Rp 54.000,-", 54000],
    ["Total Bayar : IDR 1,250,600.00", 1250600],
    ["GRANDTOTAL\nRp 19 500", 19500],
    ["Total: Rp\n35.500,50", 35500.5],
    ["Total harga 40000\nTOTAL 30000", 30000],
    ["T0TAL 32000", 32000],
    ["Total 42,000\nTOTAL Rp42.000", 42000],
    ["Jumlah Bayar Rp15.300", 15300],
    ["Total 2 item 15000\nPajak 1000\nCash 100000", null],
    ["SUBTOTAL 15.000\nKEMBALIAN 5.000\nKARTU 20000\nTOTAL QTY 123", null],
    ["TOTAL : -15000", null],
    ["TOTAL 18.10.2026", null],
    ["TOTAL Rp50.0O0", null],
    ["TOTAL 0", null],
  ])
    assert.equal(receiptFields(line).amount, expected, line);
});
test("conflicting totals are choices for review, missing details stay empty", () => {
  const fields = receiptFields(
    "Nota\nTanggal 31/02/2026\nKasir: Budi\nTOTAL 25.000\nTOTAL 30.000\nCASH 50.000"
  );
  assert.deepEqual(fields, {
    desc: "",
    date: "",
    category: "",
    amount: null,
    choices: [25000, 30000],
  });
  assert.deepEqual(receiptFields(""), {
    desc: "",
    date: "",
    category: "",
    amount: null,
    choices: [],
  });
});
test("merchant and date recognize common local headers and ignore promo expiry", () => {
  const r = receiptFields(
    "STRUK BELANJA\nNama Toko: ALFAMART\nJl Mawar 88\nTgl: 5 Desember 2026 19:00\nPromo berlaku 01/01/2027\nKopi 10.000\nTOTAL 10.000"
  );
  assert.equal(r.desc, "ALFAMART");
  assert.equal(r.date, "2026-12-05");
  assert.equal(r.category, "Groceries");
  for (const [s, d] of [
    ["2026-04-20", "2026-04-20"],
    ["01/07/26", "2026-07-01"],
    ["18 Okt 2025", "2025-10-18"],
    ["1-2-2026", "2026-02-01"],
    ["29/02/2025", ""],
    ["13/12/2026\n14/12/2026", ""],
    ["13/12/2026 10.05.20", "2026-12-13"],
  ]) {
    assert.equal(receiptFields(s).date, d, s);
  }
});
