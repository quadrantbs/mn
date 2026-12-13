import React, { useState } from "react";
import { FileUp } from "lucide-react";
import { Dialog } from "./dialogs";
import { rupiah } from "./ledger";
import { previewRows, fileTables, sheetTable, mappingError, mappedRows } from "./statements";

export function BankImport({ close, store, rows, saved }) {
  const [items, set] = useState([]);
  const [warning, warn] = useState("");
  const [busy, wait] = useState(false);
  const [index, go] = useState(0);
  const [tables, setTables] = useState([]);
  function preview(next) {
    const parsed = [],
      warnings = [];
    for (const table of next) {
      if (table.error) {
        warnings.push(table.error);
        continue;
      }
      if (table.skip) continue;
      const error = !table.entries && mappingError(table);
      if (error) {
        warnings.push(table.name + " · " + error);
        continue;
      }
      const result = table.entries || mappedRows(table);
      const valid = result.filter(Boolean);
      if (!valid.length)
        warnings.push(
          table.name + " · No clear transactions. Check the columns and payment direction."
        );
      else if (valid.length !== result.length)
        warnings.push(
          table.name + " · " + (result.length - valid.length) + " ambiguous rows skipped."
        );
      for (const entry of valid) parsed.push(entry);
    }
    setTables(next);
    set(previewRows(parsed, rows));
    go(0);
    warn(warnings.join(" "));
  }
  const chosen = items.filter((i) => i.include);
  async function select(e) {
    const files = Array.from(e.target.files);
    e.target.value = "";
    if (!files.length) return;
    set([]);
    setTables([]);
    go(0);
    warn("");
    wait(true);
    try {
      if (files.length > 12) {
        warn("Select up to 12 files at once.");
        return;
      }
      const next = [];
      for (const file of files) {
        try {
          const parts = await fileTables(file);
          if (!parts.length) throw Error("Empty file");
          next.push(...parts);
        } catch {
          next.push({
            error:
              file.name +
              " · Could not read file. Use an unlocked text PDF, CSV or XLSX up to 20 MB.",
          });
        }
      }
      preview(next);
    } finally {
      wait(false);
    }
  }
  function change(i, patch) {
    set(items.map((item, n) => (i === n ? { ...item, ...patch } : item)));
  }
  async function save() {
    if (!chosen.length) return;
    wait(true);
    const batch = chosen.map(({ row }) => ({
      ...row,
      id: crypto.randomUUID(),
      created: Date.now(),
    }));
    try {
      await store.addBatch(batch);
      saved(
        batch
          .map((r) => r.date)
          .sort()
          .at(-1)
      );
    } catch {
      warn("Could not verify the import. Refresh the ledger before trying again.");
      wait(false);
    }
  }
  return (
    <Dialog title="Import statements" close={close} busy={busy}>
      <div className="panel-body">
        <p>
          Choose up to 12 bank or e-wallet statements in CSV, XLSX or text PDF. Use IDR amounts.
          Files are read on this device. Only selected entries will be added to your{" "}
          <b>{store.cloud ? "cloud" : "device"} ledger</b>.
        </p>
        <label className="upload">
          <FileUp />
          Choose statements
          <input
            type="file"
            aria-label="Choose statements"
            multiple
            accept=".pdf,.csv,.xlsx"
            disabled={busy}
            onChange={select}
          />
        </label>
        {tables.map((table, i) => {
          if (!table.rows) return null;
          const { rows, header, map } = table;
          const update = (patch) =>
            preview(tables.map((t, j) => (i === j ? { ...table, ...patch } : t)));
          return (
            <details key={i} className="column-map" open={!!mappingError(table) && !table.skip}>
              <summary>Match columns · {table.name}</summary>
              <small>Changing a mapping rebuilds the preview and resets any edits.</small>
              <label className="inline">
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={!table.skip}
                  onChange={() => update({ skip: !table.skip })}
                />
                Include this table
              </label>
              {!table.skip && (
                <fieldset disabled={busy} className="fields">
                  <label>
                    Header row
                    <select
                      value={header}
                      onChange={(e) => update(sheetTable(table.name, rows, +e.target.value))}
                    >
                      {rows.slice(0, 50).map((r, j) => (
                        <option key={j} value={j}>
                          {j + 1} · {r.join(" ").slice(0, 36)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Date order
                    <select value={table.order} onChange={(e) => update({ order: e.target.value })}>
                      <option value="DMY">Day first</option>
                      <option value="MDY">Month first</option>
                    </select>
                  </label>
                  {Object.entries({
                    date: "Date",
                    desc: "Description",
                    amount: "Amount",
                    type: "Direction",
                    debit: "Debit",
                    credit: "Credit",
                  }).map(([key, label]) => (
                    <label key={key}>
                      {label}
                      <select
                        value={map[key]}
                        onChange={(e) => update({ map: { ...map, [key]: +e.target.value } })}
                      >
                        <option value={-1}>Unused</option>
                        {rows[header].map((cell, j) => (
                          <option key={j} value={j}>
                            {String(cell || "Column " + (j + 1))}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </fieldset>
              )}
            </details>
          );
        })}
        {warning && <p role="alert">{warning}</p>}
        {busy && <small role="status">Working…</small>}
        {items.length > 0 && (
          <>
            <p className="tip">
              Check dates, amounts and transfers against the statement. Some lines may be missing.
              Possible duplicates and internal transfers start unchecked.
            </p>
            <div className="row">
              <b>
                {chosen.length} of {items.length} selected
              </b>
              <button
                className="plain"
                disabled={busy}
                onClick={() =>
                  set(items.map((item) => ({ ...item, include: !chosen.length && !item.reason })))
                }
              >
                {chosen.length ? "Deselect all" : "Select unflagged"}
              </button>
            </div>
            <div className="bank-list">
              {items.slice(index, index + 25).map(({ row, reason, include }, j) => (
                <div key={j + index}>
                  <label className="inline">
                    <input
                      type="checkbox"
                      checked={include}
                      disabled={busy}
                      onChange={() => change(j + index, { include: !include })}
                    />
                    <span>
                      {row.desc}
                      <small>
                        {row.date} · {rupiah(row.amount)}
                      </small>
                    </span>
                  </label>
                  {reason && <small className="flag">{reason}</small>}
                  <div className="fields">
                    <select
                      aria-label={"Type " + (j + index + 1)}
                      value={row.type}
                      disabled={busy}
                      onChange={(e) => change(j + index, { row: { ...row, type: e.target.value } })}
                    >
                      <option value="expense">Expense</option>
                      <option value="income">Income</option>
                    </select>
                    <input
                      aria-label={"Category " + (j + index + 1)}
                      maxLength={120}
                      value={row.category}
                      disabled={busy}
                      onChange={(e) =>
                        change(j + index, { row: { ...row, category: e.target.value } })
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
            {items.length > 25 && (
              <div className="row">
                <button disabled={!index} onClick={() => go(index - 25)}>
                  Previous
                </button>
                <small>
                  {index + 1}–{Math.min(index + 25, items.length)}
                </small>
                <button disabled={index + 25 >= items.length} onClick={() => go(index + 25)}>
                  Next
                </button>
              </div>
            )}
            <button
              className="primary"
              disabled={busy || !chosen.length || chosen.some((i) => !i.row.category.trim())}
              onClick={save}
            >
              Import selected ({chosen.length})
            </button>
          </>
        )}
      </div>
    </Dialog>
  );
}
