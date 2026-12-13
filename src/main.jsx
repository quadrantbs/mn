import { Alerts } from "./Alerts";
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowRight,
  ChevronRight,
  ChevronLeft,
  CalendarDays,
  Plus,
  Sun,
  Moon,
  Download,
  Search,
  Paperclip,
  Pencil,
  Wallet,
  ReceiptText,
  Landmark,
  ShoppingBasket,
  Car,
  HeartPulse,
  ShoppingBag,
  Popcorn,
  BookOpen,
  Utensils,
  Lightbulb,
  Tag,
  ChartColumn,
  SlidersHorizontal,
  ShieldCheck,
  Sparkles,
  Cloud,
  HardDrive,
  FileUp,
} from "lucide-react";
import "@fontsource-variable/manrope";
import "./style.css";
import { filterRows, monthLabel, rupiah, shift, summarize, toCSV, today } from "./ledger";
import { Account, Session } from "./session";
import { Assistant } from "./Assistant.jsx";
import { deviceChats } from "./chatStore";
import { BankImport } from "./BankImport";
import "./next.css";
import { Editor, Import, Budget } from "./dialogs";

const icons = {
  "Food & drink": Utensils,
  Groceries: ShoppingBasket,
  Transport: Car,
  Health: HeartPulse,
  Shopping: ShoppingBag,
  Leisure: Popcorn,
  Education: BookOpen,
  Bills: Lightbulb,
  Salary: Landmark,
};
const colors = ["#369f80", "#efa85b", "#907cda", "#de7772", "#538fce", "#b19753"];
const current = today().slice(0, 7);

function Month({ month, set }) {
  return (
    <div className="month">
      <button aria-label="Previous month" onClick={() => set(shift(month, -1))}>
        <ChevronLeft />
      </button>
      <label>
        <CalendarDays />
        {monthLabel(month)}
        <input
          type="month"
          aria-label="Select month"
          value={month}
          onChange={(e) => {
            if (/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value)) set(e.target.value);
          }}
          onClick={(e) => {
            try {
              e.target.showPicker();
            } catch {}
          }}
        />
      </label>
      <button aria-label="Next month" onClick={() => set(shift(month, 1))}>
        <ChevronRight />
      </button>
    </div>
  );
}

function Summary({ stats, budget, edit }) {
  const { income, expense, balance } = stats;
  const percent = budget ? Math.round((expense / budget) * 100) : 0;
  return (
    <div className="summary grid">
      <section className="balance card">
        <svg
          className="contour"
          viewBox="0 0 400 240"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {Array.from({ length: 27 }, (_, i) => (
            <path
              key={i}
              d={`M${-30 + 6 * i} 265 C ${175 + 3 * i} ${120 - i * 6},${285 + 3 * i} ${
                315 - i * 5
              },${385 + 4 * i} -35`}
            />
          ))}
        </svg>
        <div className="caption">
          <Wallet /> Monthly balance
        </div>
        <strong>{rupiah(balance)}</strong>
        <div className="split">
          {[
            ["Income", income, ArrowDownLeft],
            ["Expenses", expense, ArrowUpRight],
          ].map(([label, value, Icon]) => (
            <div key={label}>
              <span className="circle">
                <Icon />
              </span>
              <div>
                <small>{label}</small>
                <b>{rupiah(value)}</b>
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className="card budget">
        <div className="row">
          <h2>Monthly budget</h2>
          <button className="plain" onClick={edit}>
            <Pencil />
            {budget ? "Edit" : "Set budget"}
          </button>
        </div>
        <div className="budget-body">
          <div
            className={"ring " + (expense > budget && budget ? "over" : "")}
            style={{ "--progress": Math.min(percent, 100) + "%" }}
          >
            <b>{budget ? percent > 999 ? "999%+" : percent + "%" : <Wallet />}</b>
          </div>
          <div>
            {budget ? (
              <>
                <small>{expense > budget ? "Over budget" : "Remaining"}</small>
                <b>{rupiah(Math.abs(budget - expense))}</b>
                <small>of {rupiah(budget)}</small>
              </>
            ) : (
              <>
                <b>No limit set</b>
                <small>Set a spending limit for this month.</small>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function Charts({ rows, stats, month, setMonth }) {
  const months = Array.from({ length: 6 }, (_, i) => shift(month, i - 5));
  const data = months.map((date) => ({ ...summarize(rows, date), date }));
  const max = Math.max(1, ...data.flatMap((d) => [d.income, d.expense]));
  const [hover, setHover] = useState(null);
  const focused = data.find((d) => d.date === hover);
  return (
    <div className="grid">
      <section className="card trends">
        <div className="row">
          <h2>Cash flow</h2>
          <div className="legend">
            <span>Income</span>
            <span>Expenses</span>
          </div>
        </div>
        <div className="plot">
          {data.map((d) => (
            <button
              key={d.date}
              aria-label={
                monthLabel(d.date) +
                ", income " +
                rupiah(d.income) +
                ", expenses " +
                rupiah(d.expense)
              }
              onMouseEnter={() => setHover(d.date)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(d.date)}
              onBlur={() => setHover(null)}
              onClick={() => {
                setHover(null);
                setMonth(d.date);
              }}
            >
              <div>
                <i style={{ height: (100 * d.income) / max + "%" }} />
                <i style={{ height: (100 * d.expense) / max + "%" }} />
              </div>
              <small>{monthLabel(d.date, true)}</small>
            </button>
          ))}
          {!rows.length && <p>Add your first transaction to see your cash flow.</p>}
        </div>
        <small className="hint">
          {focused
            ? monthLabel(focused.date) +
              " · In " +
              rupiah(focused.income) +
              " · Out " +
              rupiah(focused.expense)
            : "Select a month to view its activity"}
        </small>
      </section>
      <section className="card breakdown">
        <div className="row">
          <h2>Spending by category</h2>
          <ChartColumn />
        </div>
        {stats.groups.length ? (
          <>
            <div className="stack">
              {stats.groups.map(([name, amount], i) => (
                <i
                  key={name}
                  style={{
                    width: (100 * amount) / stats.expense + "%",
                    background: colors[i % colors.length],
                  }}
                />
              ))}
            </div>
            <div className="groups">
              {stats.groups.map(([name, amount], i) => (
                <div key={name}>
                  <i style={{ background: colors[i % colors.length] }} />
                  <span>{name}</span>
                  <b>{rupiah(amount)}</b>
                  <small>{Math.round((100 * amount) / stats.expense)}%</small>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="empty">
            <ReceiptText />
            No expenses this month
          </div>
        )}
      </section>
    </div>
  );
}

function download(rows, month) {
  const url = URL.createObjectURL(new Blob([toCSV(rows)], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "monetary-note-" + (month || "all") + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Transactions({ rows, month, all, open, edit }) {
  const [type, setType] = useState("");
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [every, setEvery] = useState(false);
  const period = every ? "" : month;
  const filtered = filterRows(rows, { month: period, type, category, query });
  return (
    <section className="card transactions">
      <div className="row">
        <h2>{all ? "All transactions" : "Recent transactions"}</h2>
        {all ? (
          <button
            className="plain"
            onClick={() => download(filtered, period)}
            disabled={!filtered.length}
          >
            <Download />
            Export CSV
          </button>
        ) : (
          <button className="plain" onClick={open}>
            View all <ArrowRight />
          </button>
        )}
      </div>
      {all && (
        <div className="filters">
          <label>
            <Search />
            <input
              type="search"
              aria-label="Search transactions"
              placeholder="Search transactions"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <select
            aria-label="Period"
            value={every ? "all" : "month"}
            onChange={(e) => setEvery(e.target.value === "all")}
          >
            <option value="month">{monthLabel(month)}</option>
            <option value="all">All months</option>
          </select>
          <select
            aria-label="Transaction type"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="">All types</option>
            <option value="income">Income</option>
            <option value="expense">Expense</option>
          </select>
          <select
            aria-label="Filter category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All categories</option>
            {[...new Set(rows.map((r) => r.category))].sort().map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
      )}
      {!filtered.length && (
        <div className="empty">
          {all ? <SlidersHorizontal /> : <ReceiptText />}
          {all ? "No transactions match these filters." : "No transactions this month."}
        </div>
      )}
      {(all ? filtered : filtered.slice(0, 5)).map((r) => {
        const Icon = Object.hasOwn(icons, r.category)
          ? icons[r.category]
          : r.type === "income"
            ? Landmark
            : Tag;
        const date = new Date(r.date + "T12:00:00").toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
        });
        return (
          <button key={r.id} className={"transaction " + r.type} onClick={() => edit(r)}>
            <span className="circle">
              <Icon />
            </span>
            <div>
              <b>
                {r.desc} {r.photo && <Paperclip aria-label="Photo attached" />}
              </b>
              <small>
                {r.category} · {date}
              </small>
            </div>
            <strong>
              {r.type === "income" ? "+" : "−"}
              {rupiah(r.amount)}
            </strong>
            <ChevronRight />
          </button>
        );
      })}
    </section>
  );
}

function App({ store, account }) {
  const [dark, setDark] = useState(() => {
    try {
      return (
        (localStorage.getItem("mn:theme") ||
          (matchMedia("(prefers-color-scheme:dark)").matches ? "dark" : "light")) === "dark"
      );
    } catch {
      return false;
    }
  });
  const [month, setMonth] = useState(current);
  const [all, setAll] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [modal, setModal] = useState(null);
  const [logs, setLogs] = useState({ current: null, quota: null, pause: 0 });
  const chats = store.chats || deviceChats;
  const seq = useRef(0);
  async function refresh() {
    const id = ++seq.current;
    try {
      const result = await store.load();
      if (id === seq.current) {
        setData(result);
        setError("");
      }
    } catch {
      if (id === seq.current)
        setError(
          store.cloud
            ? "Unable to refresh the cloud ledger. Check your connection and reload."
            : "Cannot open local storage. Allow site data in this browser, then reload."
        );
    }
  }
  useEffect(() => {
    refresh();
    const focus = () => refresh();
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    try {
      localStorage.setItem("mn:theme", dark ? "dark" : "light");
    } catch {}
  }, [dark]);
  function close() {
    setModal(null);
  }
  function saved(date) {
    if (modal?.draft) {
      const done = modal.draft;
      const current = {
        ...logs.current,
        turns: logs.current.turns.map((turn) => ({
          ...turn,
          drafts: turn.drafts.map((d) => (d === done ? { ...d, done: true } : d)),
        })),
      };
      setLogs((prev) => ({ ...prev, current, saving: true }));
      chats
        .write(current)
        .then((record) =>
          setLogs((prev) => ({ ...prev, current: record, saving: false, dirty: false }))
        )
        .catch(() => setLogs((prev) => ({ ...prev, saving: false, dirty: true })));
    }
    if (date) setMonth(date.slice(0, 7));
    close();
    refresh();
  }
  function navigate(value) {
    setAll(value);
    window.scrollTo(0, 0);
  }
  const props = { close, saved, month, store };
  const stats = data && summarize(data.rows, month);
  return (
    <>
      <header>
        <div className="shell row">
          <button className="brand" onClick={() => navigate(false)}>
            <img src={import.meta.env.BASE_URL + "note.svg"} alt="" />
            Monetary Note
          </button>
          <nav>
            {["Overview", "Transactions"].map((name, i) => (
              <button key={name} aria-pressed={all === !!i} onClick={() => navigate(!!i)}>
                {name}
              </button>
            ))}
          </nav>
          <button
            aria-label={dark ? "Light mode" : "Dark mode"}
            className="icon"
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          <button
            disabled={!data}
            onClick={() => setModal({ kind: "edit" })}
            className="primary add"
          >
            <Plus />
            Add <span>transaction</span>
          </button>
        </div>
      </header>
      <main className="shell">
        {error && <p role="alert">{error}</p>}
        <div className="ledger-tools">
          <button onClick={() => setModal({ kind: "account" })}>
            {account ? <Cloud /> : <HardDrive />}
            {account ? "Cloud" : "Device"}
          </button>
          <button disabled={!data} onClick={() => setModal({ kind: "bank" })}>
            <FileUp />
            Import statements
          </button>
          <button
            disabled={!data}
            className="agent-btn"
            onClick={() => setModal({ kind: "assistant" })}
          >
            <Sparkles />
            Assistant
          </button>
          <Alerts
            data={data}
            account={account}
            store={store}
            proposal={modal?.reminder}
            clearProposal={close}
          />
        </div>
        {modal?.kind === "account" && <Account close={close} account={account} />}

        {!data && !error && <p>Opening your ledger…</p>}
        {data && (
          <>
            <div className="page-title row">
              <h1>{all ? "Transactions" : "Overview"}</h1>
              <Month month={month} set={setMonth} />
            </div>
            {data.legacy?.rows?.length > 0 && (
              <div className="banner row">
                Found {data.legacy.rows.length} older entries on this device.
                <button className="plain" onClick={() => setModal({ kind: "import" })}>
                  Review import <ArrowRight />
                </button>
              </div>
            )}
            {(data.legacy?.unreadable || data.legacy?.skipped > 0) && (
              <p role="alert">
                Some old entries could not be read. The original data is unchanged.
              </p>
            )}
            {!all && (
              <>
                <Summary
                  stats={stats}
                  budget={data.budgets[month]}
                  edit={() => setModal({ kind: "budget" })}
                />
                <Charts rows={data.rows} stats={stats} month={month} setMonth={setMonth} />
              </>
            )}
            <Transactions
              key={all ? "all" : "recent"}
              rows={data.rows}
              month={month}
              all={all}
              open={() => navigate(true)}
              edit={(row) => setModal({ kind: "edit", row })}
            />
            <footer>
              <ShieldCheck />
              {account
                ? "Private cloud ledger · Refresh to see updates from your other devices."
                : "Stored in this browser only. Clearing site data removes your records and photos."}
            </footer>
            {modal?.kind === "edit" && (
              <Editor
                {...props}
                draft={modal.draft}
                existing={modal.row}
                custom={data.rows.map((r) => r.category)}
              />
            )}
            {modal?.kind === "assistant" && (
              <Assistant
                {...props}
                rows={data.rows}
                budgets={data.budgets}
                logs={logs}
                chats={chats}
                setLogs={setLogs}
                remind={(reminder) => setModal({ kind: "reminder", reminder })}
                review={(draft) => setModal({ kind: "edit", draft })}
              />
            )}
            {modal?.kind === "bank" && <BankImport {...props} rows={data.rows} />}
            {modal?.kind === "budget" && <Budget {...props} amount={data.budgets[month]} />}
            {modal?.kind === "import" && <Import {...props} initial={data.legacy.rows} />}
          </>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")).render(<Session App={App} />);
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () =>
    navigator.serviceWorker.register(import.meta.env.BASE_URL + "sw.js").catch(() => {})
  );
}
