import { test } from "node:test";
import assert from "node:assert/strict";
import {
  csvRows,
  statementRows,
  mappedRows,
  sheetTable,
  mappingError,
  previewRows,
} from "../src/statements.js";
import { configurePush } from "../src/notifications.js";
test("bank and wallet formats, date order and conflicting directions", () => {
  const items = csvRows(
    'Bank report\nPosting Date,Remarks,Debit,Credit\n13/12/2026,Rail,"21,000.00",0\n14/12/2026,Refund,,34000'
  );
  assert.deepEqual(
    items.map((r) => [r.type, r.amount]),
    [
      ["expense", 21000],
      ["income", 34000],
    ]
  );
  const wallet = csvRows(
    "Waktu Transaksi;Nama Merchant;Jumlah;Jenis Transaksi\n13/12/2026 11:35;Rail;Rp21.000,00;Keluar\n13/12/2026;Refund;-200;Credit"
  );
  assert.equal(wallet[1], null);
  assert.equal(previewRows(wallet.slice(0, 1), items)[0].include, false);
  const table = sheetTable("data", [
    ["When", "Item", "Value"],
    ["12/25/2026", "Test", -770],
  ]);
  assert(mappingError(table));
  table.map = { ...table.map, date: 0, desc: 1, amount: 2 };
  table.order = "MDY";
  assert.equal(mappedRows(table)[0].date, "2026-12-25");
  const pdf = statementRows([
    "13/12/2026 Bus 30.000 DB 200.000",
    "13/12/2026 Lunch CR 40.000",
    "14/12/2026 No direction 200000",
  ]);
  assert.deepEqual(
    pdf.map((r) => r?.amount),
    [30000, 40000, undefined]
  );
});
test("permission refusal, subscription opt-in and unsubscribe", async (t) => {
  let permission = "denied",
    subscriptions = 0,
    unsubscribed = 0;
  const sub = {
    endpoint: "https://fcm.googleapis.com/fixture",
    toJSON: () => ({ keys: { test: true } }),
    unsubscribe: async () => {
      unsubscribed++;
    },
  };
  const manager = {
    getSubscription: async () => (subscriptions ? sub : null),
    subscribe: async () => {
      subscriptions++;
      return sub;
    },
  };
  const mock = {
    window: { PushManager: {}, Notification: {} },
    Notification: { requestPermission: async () => permission },
    navigator: { serviceWorker: { getRegistration: async () => ({ pushManager: manager }) } },
  };
  for (const [k, v] of Object.entries(mock)) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { value: v, configurable: true });
    t.after(() => (prev ? Object.defineProperty(globalThis, k, prev) : delete globalThis[k]));
  }
  const changes = [],
    store = { cloud: true, setPush: async (...args) => changes.push(args) },
    on = { push: true, daily: true },
    off = { push: false };
  await assert.rejects(configurePush(store, on, off, "fixture"), /blocked/);
  assert.equal(subscriptions, 0);
  permission = "granted";
  await configurePush(store, on, off, "fixture");
  await configurePush(store, off, on, "fixture");
  assert.equal(subscriptions, 1);
  assert.equal(unsubscribed, 1);
  assert.deepEqual(
    changes.map((args) => args[1]),
    [{ test: true }, null]
  );
});
