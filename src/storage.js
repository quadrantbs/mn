import { openDB } from "idb";
import { legacyRows } from "./ledger";

let connection;
function db() {
  return (connection ??= openDB("monetary-note-v1", 1, {
    upgrade(database) {
      for (const name of ["transactions", "photos", "settings"]) database.createObjectStore(name);
    },
  }));
}

export async function load() {
  const database = await db();
  const tx = database.transaction(["transactions", "settings"]);
  const [rows, budgets, imported] = await Promise.all([
    tx.objectStore("transactions").getAll(),
    tx.objectStore("settings").get("budgets"),
    tx.objectStore("settings").get("imported"),
  ]);
  let legacy;
  if (!imported) {
    try {
      const raw = localStorage.getItem("rows");
      if (raw) legacy = legacyRows(raw);
    } catch {
      legacy = { unreadable: true };
    }
  }
  return {
    rows: rows.sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0)),
    budgets: budgets || {},
    legacy,
  };
}

export async function saveRow(row, photo) {
  // WebKit may reject Blob values in private sessions. Prepare bytes before
  // opening the transaction so the photo and metadata commit together.
  const bytes = photo ? await photo.arrayBuffer() : null;
  const tx = (await db()).transaction(["transactions", "photos"], "readwrite");
  const { id } = row;
  const photos = tx.objectStore("photos");
  await Promise.all([
    tx.objectStore("transactions").put({ ...row, photo: !!photo }, id),
    bytes ? photos.put(bytes, id) : photos.delete(id),
    tx.done,
  ]);
}

export async function removeRow({ id }) {
  const tx = (await db()).transaction(["transactions", "photos"], "readwrite");
  await Promise.all([
    tx.objectStore("transactions").delete(id),
    tx.objectStore("photos").delete(id),
    tx.done,
  ]);
}

export async function getPhoto({ id }) {
  const bytes = await (await db()).get("photos", id);
  return bytes ? new Blob([bytes], { type: "image/jpeg" }) : null;
}

export async function saveBudget(month, amount) {
  const tx = (await db()).transaction("settings", "readwrite");
  const current = (await tx.store.get("budgets")) || {};
  if (amount) current[month] = amount;
  else delete current[month];
  await Promise.all([tx.store.put(current, "budgets"), tx.done]);
}

export async function addBatch(rows) {
  const tx = (await db()).transaction("transactions", "readwrite");
  await Promise.all([...rows.map((r) => tx.store.add(r, r.id)), tx.done]);
}

export async function importRows(rows) {
  const tx = (await db()).transaction(["transactions", "settings"], "readwrite");
  const settings = tx.objectStore("settings");
  if (await settings.get("imported")) return;
  const entries = tx.objectStore("transactions");
  await Promise.all([
    ...rows.map(({ original, ...row }) => entries.add(row, row.id)),
    settings.put(true, "imported"),
    tx.done,
  ]);
}
