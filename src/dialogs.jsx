import React, { useState, useEffect, useRef } from "react";
import { X, Camera, ImagePlus, Trash2, ScanLine, Check, LoaderCircle } from "lucide-react";
import { categories, monthLabel, suggest, today, validDate, validAmount, rupiah } from "./ledger";
import { importRows } from "./storage";
import { compress, scanReceipt } from "./receipt";

export function Dialog({ title, close, children, busy }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="row dialog-head">
        <h2 id="dialog-title">{title}</h2>
        <button className="icon" disabled={busy} onClick={close} aria-label="Close">
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}

function useWrite(saved) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function write(action, date) {
    setBusy(true);
    try {
      await action();
      saved(date);
    } catch {
      setError("Could not verify the change. Refresh and check your ledger before retrying.");
      setBusy(false);
    }
  }
  return { error, setError, busy, write };
}

function Amount({ value, set, required = true }) {
  return (
    <label>
      Amount (IDR)
      <div className="amount">
        <span>Rp</span>
        <input
          required={required}
          aria-label="Amount (IDR)"
          inputMode="decimal"
          placeholder="0"
          type="number"
          min="0.01"
          max="9999999999999"
          step="0.01"
          value={value}
          onChange={(e) => set(e.target.value)}
        />
      </div>
    </label>
  );
}

export function Budget({ amount, month, close, saved, store }) {
  const [value, set] = useState(amount || "");
  const { busy, error, write } = useWrite(saved);
  return (
    <Dialog title="Monthly budget" close={close} busy={busy}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          write(() => store.saveBudget(month, Number(value)));
        }}
      >
        <p>Spending limit for {monthLabel(month)}</p>
        <Amount value={value} set={set} />
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          {amount && (
            <button
              type="button"
              className="danger"
              disabled={busy}
              onClick={() => write(() => store.saveBudget(month, 0))}
            >
              Remove limit
            </button>
          )}
          <button className="primary" disabled={busy}>
            Save budget
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function Import({ initial, close, saved }) {
  const [rows, set] = useState(initial);
  const { busy, error, write } = useWrite(saved);
  return (
    <Dialog title="Review older entries" close={close} busy={busy}>
      <p>
        The original app had no transaction types. Choose income or expense for each entry. Amounts
        use absolute values. The original list will stay untouched.
      </p>
      <div className="import">
        {rows.map((r, i) => (
          <label key={r.id}>
            <span>
              {r.desc} · {r.category}
              <small>
                {r.date} · Rp {r.original}
              </small>
            </span>
            <select
              aria-label={"Type for " + r.desc}
              value={r.type}
              onChange={(e) =>
                set(rows.map((item, j) => (i === j ? { ...item, type: e.target.value } : item)))
              }
            >
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
          </label>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button
          disabled={busy}
          className="primary"
          onClick={() =>
            write(
              () => importRows(rows),
              rows
                .map((r) => r.date)
                .sort()
                .at(-1)
            )
          }
        >
          Import {rows.length} entries
        </button>
      </div>
    </Dialog>
  );
}

export function Editor({ existing, custom, month, close, saved, store, draft, scanFirst }) {
  const initial = existing || draft;
  const [type, setType] = useState(initial?.type || "expense");
  const [pickerOnly, setPickerOnly] = useState(!!scanFirst);
  const [defaultDate] = useState(() =>
    scanFirst || today().startsWith(month) ? today() : month + "-01"
  );
  // Explicit edits (including cleared fields) take precedence over any later OCR result.
  const [enteredDate, setDate] = useState(initial?.date);
  const [enteredAmount, setAmount] = useState(initial?.amount);
  const [enteredDesc, setDesc] = useState(initial?.desc);
  const [manual, setManual] = useState(initial?.category || "");
  const [customName, setCustomName] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState("");
  const [loading, setLoading] = useState(!!existing?.photo);
  const [scan, setScan] = useState("");
  const [fields, setFields] = useState(null);
  const [photoError, setPhotoError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const { busy, error, setError, write } = useWrite(saved);
  const request = useRef(null);
  const expense = type === "expense";
  const detected = expense ? fields : null;
  const match = detected?.category;
  const date = enteredDate ?? (detected?.date || defaultDate);
  const amount = enteredAmount ?? detected?.amount ?? "";
  const desc = enteredDesc ?? detected?.desc ?? "";
  const reading = scan === "reading";
  const missing = [
    !validAmount(Number(amount)) && "amount",
    !desc.trim() && "description",
    !detected?.date && enteredDate === undefined && "date",
    !match && !manual && customName === null && "category",
  ].filter(Boolean);
  const suggestion = expense ? match || suggest(desc) : "";
  const category = customName === null ? manual || suggestion || "Other" : customName.trim();
  const options = [
    ...new Set([
      ...categories[type],
      ...custom.filter((name) => !Object.values(categories).flat().includes(name)),
      ...(customName === null ? [category] : []),
    ]),
  ];

  useEffect(() => {
    let active = true;
    if (existing?.photo)
      store
        .getPhoto(existing)
        .then((blob) => {
          if (!active) return;
          if (!blob) throw Error();
          setPhoto(blob);
          setLoading(false);
        })
        .catch(() => {
          if (active)
            setPhotoError("Could not load the saved photo. Close and retry to avoid losing it.");
        });
    return () => {
      active = false;
      request.current?.abort();
    };
  }, [existing]);
  useEffect(() => {
    if (!photo) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function stop() {
    request.current?.abort();
    setScan("");
    setFields(null);
    setPhotoError("");
  }
  async function attach(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    request.current?.abort();
    setPhotoError("");
    setError("");
    if (reading) setScan("failed");
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setLoading(true);
    let jpeg;
    try {
      jpeg = await compress(file);
      if (signal.aborted) return;
      setPhoto(jpeg);
      setFields(null);
      setPickerOnly(false);
    } catch {
      setPhotoError("Could not read this image. Choose a JPEG, PNG or WebP under 20 MB.");
      return;
    } finally {
      setLoading(false);
    }
    setScan("reading");
    const timeout = setTimeout(() => {
      controller.abort();
      setScan("failed");
    }, 45000);
    signal.addEventListener("abort", () => clearTimeout(timeout), { once: true });
    try {
      const result = await scanReceipt(jpeg, signal);
      if (!signal.aborted) {
        setFields(result);
        setScan("review");
      }
    } catch {
      if (!signal.aborted) setScan("failed");
    } finally {
      clearTimeout(timeout);
    }
  }
  function submit(e) {
    e.preventDefault();
    if (reading || loading || busy || pickerOnly) return;
    if (!category || !desc.trim() || !validAmount(Number(amount)) || !validDate(date)) {
      setError("Enter a description, category, valid date and positive amount.");
      return;
    }
    if (
      !expense &&
      photo &&
      !window.confirm("Changing to income will remove the attached photo. Continue?")
    )
      return;
    const row = {
      id: existing?.id ?? crypto.randomUUID(),
      created: existing?.created ?? Date.now(),
      type,
      date,
      amount: Number(amount),
      desc: desc.trim(),
      category,
    };
    write(() => store.saveRow(row, expense ? photo : null, existing), date);
  }
  const receiptPanel = expense && (
    <div className={"receipt" + (pickerOnly ? " receipt-start" : "")}>
      {pickerOnly ? (
        <div className="scan-guide">
          <ScanLine size={30} />
          <b>Capture the full receipt</b>
          <p>
            Include the store name, date and final total. Keep the paper flat and the text in focus.
          </p>
        </div>
      ) : (
        !preview && (
          <div className="row">
            <b>Scan a receipt</b>
            <small>Optional</small>
          </div>
        )
      )}
      {preview && (
        <div className="row preview">
          <a href={preview} target="_blank" rel="noreferrer" title="Open receipt">
            <img src={preview} alt="View attached receipt" />
          </a>
          <div className="scan-review" aria-live="polite">
            {reading ? (
              <>
                <b>
                  <LoaderCircle className="spin" />
                  Reading receipt…
                </b>
                <button
                  type="button"
                  className="plain"
                  onClick={() => {
                    request.current?.abort();
                    setScan("failed");
                  }}
                >
                  Enter manually
                </button>
              </>
            ) : scan === "failed" ? (
              <>
                <b>Enter details manually</b>
                <small>Could not scan this photo. You can still attach it.</small>
              </>
            ) : detected ? (
              <>
                <b>Review before saving</b>
                <small>
                  {missing.length
                    ? "Check " + missing.join(", ") + "."
                    : "Verify the details against your receipt."}
                </small>
              </>
            ) : (
              <b>Receipt photo</b>
            )}
          </div>
          <button
            type="button"
            className="icon"
            aria-label="Remove photo"
            title="Remove photo"
            disabled={loading || busy}
            onClick={() => {
              stop();
              setPhoto(null);
            }}
          >
            <Trash2 />
          </button>
        </div>
      )}
      <div className="fields">
        {[
          ["Camera", Camera, "environment"],
          ["Gallery", ImagePlus, undefined],
        ].map(([label, Icon, capture]) => (
          <label className="upload" key={label}>
            <Icon />
            {label}
            <input
              aria-label={label}
              disabled={busy || loading}
              type="file"
              accept="image/*"
              capture={capture}
              onChange={attach}
            />
          </label>
        ))}
      </div>

      <small aria-live="polite">
        {loading
          ? "Preparing photo…"
          : pickerOnly
            ? "Scanned on this device. Nothing is saved until you confirm."
            : store.cloud
              ? "The photo goes to your private cloud ledger when you save."
              : "The photo is saved on this device only."}
      </small>
      {photoError && <p role="alert">{photoError}</p>}
    </div>
  );
  return (
    <Dialog
      title={
        existing
          ? "Edit transaction"
          : draft
            ? "Review transaction"
            : pickerOnly
              ? "Scan receipt"
              : expense && photo
                ? "Review expense"
                : "New transaction"
      }
      close={close}
      busy={busy}
    >
      {confirm ? (
        <>
          <p>Delete this transaction{photo ? " and its photo" : ""}? This cannot be undone.</p>
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button disabled={busy} onClick={() => setConfirm(false)}>
              Cancel
            </button>
            <button
              className="danger"
              disabled={busy}
              onClick={() => write(() => store.removeRow(existing))}
            >
              Confirm delete
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={submit} className={photo || pickerOnly ? "scan-form" : undefined}>
          {(scanFirst || photo) && receiptPanel}
          {pickerOnly ? (
            <button
              type="button"
              className="plain"
              disabled={loading}
              onClick={() => setPickerOnly(false)}
            >
              Enter manually
            </button>
          ) : (
            <>
              {!(scanFirst && photo) && (
                <div className="toggle">
                  {["expense", "income"].map((t) => (
                    <button
                      disabled={loading || busy || reading}
                      aria-pressed={type === t}
                      type="button"
                      key={t}
                      onClick={() => {
                        if (type !== t) {
                          setType(t);
                          setManual("");
                          setCustomName(null);
                          setError("");
                        }
                      }}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
              <Amount value={amount} set={setAmount} />
              {!!detected?.choices.length && (
                <div className="scan-choices">
                  <small>Multiple totals found. Choose one or type the correct amount.</small>
                  {detected.choices.map((n) => (
                    <button
                      className="plain"
                      type="button"
                      key={n}
                      aria-pressed={Number(amount) === n}
                      onClick={() => setAmount(n)}
                    >
                      {rupiah(n)}
                    </button>
                  ))}
                </div>
              )}
              <label>
                Description
                <input
                  required
                  placeholder={expense ? "e.g. Kopi susu" : "e.g. Monthly salary"}
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                />
              </label>
              <div className="fields">
                <label>
                  Category
                  <select
                    value={customName === null ? category : ""}
                    onChange={(e) => {
                      setCustomName(e.target.value ? null : "");
                      setManual(e.target.value);
                    }}
                  >
                    {options.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                    <option value="">Custom…</option>
                  </select>
                </label>
                <label>
                  Date
                  <input
                    required
                    type="date"
                    max="9999-12-31"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
              </div>
              {customName !== null && (
                <label>
                  Custom category
                  <input
                    required
                    value={customName}
                    maxLength={60}
                    onChange={(e) => setCustomName(e.target.value)}
                  />
                </label>
              )}
              {!scanFirst && !photo && receiptPanel}
              {suggestion && (!scanFirst || suggestion !== category) && (
                <div className="suggestion">
                  <ScanLine />
                  {match ? "Receipt" : "Description"} suggests {suggestion}
                  {(manual || customName !== null) && category !== suggestion && (
                    <button
                      className="plain"
                      type="button"
                      onClick={() => {
                        setManual("");
                        setCustomName(null);
                      }}
                    >
                      Use suggestion
                    </button>
                  )}
                </div>
              )}
              {error && <p role="alert">{error}</p>}
              <div className="actions">
                {existing && (
                  <button
                    type="button"
                    className="danger"
                    disabled={busy}
                    onClick={() => setConfirm(true)}
                  >
                    <Trash2 />
                    Delete
                  </button>
                )}
                <button className="primary" disabled={busy || loading || reading}>
                  <Check />
                  {existing ? "Save changes" : "Save transaction"}
                </button>
              </div>
            </>
          )}
        </form>
      )}
    </Dialog>
  );
}
