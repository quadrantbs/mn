import React, { useEffect, useRef, useState } from "react";
import { ArrowUp, History, Plus, ShieldCheck, Sparkles, Trash2, ChevronLeft } from "lucide-react";
import { Dialog } from "./dialogs";
import { today, rupiah, monthLabel } from "./ledger";
import { appendTurn, chatTurn, newChat, routeChat, shareableContext } from "./chat";

const live = import.meta.env.VITE_MN_GENERAL_CHAT === "enabled";
const choices = [
  "Kenapa pengeluaran naik?",
  "Beli bensin 50 ribu",
  "Cari kopi",
  "Ringkas riwayat chat",
  "Halo, apa kabar?",
];
const sources = {
  general: "Gemini Free",
  ledger: "On device",
  history: "Chat history",
  demo: "Fictional demo",
};
function Transcript({ turn, review, remind, busy }) {
  return (
    <article>
      <div className="bubble">{turn.question}</div>
      <small className="source">{turn.simulated ? "Simulation" : sources[turn.kind]}</small>
      {!!turn.trace.length && (
        <ol className="steps">
          {turn.trace.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      )}
      <div className="reply">
        {turn.answer}
        {turn.drafts.map((draft, i) => (
          <div key={i} className="chat-draft">
            <small>
              {draft.date} · {draft.category} · {draft.type}
            </small>
            <b>
              {draft.desc} · {rupiah(draft.amount)}
            </b>
            {draft.done ? (
              <small>Saved</small>
            ) : (
              <button
                disabled={busy}
                type="button"
                className="primary"
                onClick={() => review(draft)}
              >
                Review draft
              </button>
            )}
          </div>
        ))}
        {turn.reminder && (
          <button
            className="primary"
            type="button"
            disabled={busy}
            onClick={() => remind(turn.reminder)}
          >
            Review reminder
          </button>
        )}
      </div>
    </article>
  );
}

export function Assistant({
  store,
  rows,
  budgets,
  month,
  close,
  review,
  remind,
  logs,
  setLogs,
  chats,
}) {
  const [message, set] = useState(""),
    [context, share] = useState(false),
    [consent, allow] = useState(false);
  const [busy, wait] = useState(""),
    [warning, warn] = useState(""),
    [steps, setSteps] = useState([]);
  const [sessions, list] = useState(null),
    [filter, search] = useState(""),
    [deleting, confirm] = useState(null);
  const end = useRef(null),
    active = useRef(null);
  const { current: chat, pause, quota, dirty, saving } = logs;
  const kind = routeChat(message);
  const general = kind === "general";
  const remote = kind === "demo" || (general && live);
  const limited = remote && pause > Date.now();
  const locked = !!busy || !!saving;
  const pairs = general && chat ? shareableContext(chat) : [];
  const disabled =
    locked ||
    dirty ||
    !chat ||
    !message.trim() ||
    kind === "private" ||
    limited ||
    (remote && !store.cloud) ||
    (general && !consent);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (!pause) return;
    const timer = setTimeout(
      () => setLogs((l) => ({ ...l, pause: 0, quota: null })),
      Math.max(0, pause - Date.now())
    );
    return () => clearTimeout(timer);
  }, [pause, setLogs]);
  useEffect(() => {
    let alive = true;
    if (dirty || saving) return;
    wait("Opening chat…");
    (async () => {
      const headers = await chats.list();
      const chosen = chat ? headers.find((h) => h.id === chat.id) : headers[0];
      const record = chosen ? await chats.read(chosen.id) : newChat();
      if (alive) setLogs((l) => ({ ...l, current: record }));
    })()
      .catch(() => {
        if (alive) warn("Could not load chats. Reopen the assistant to try again.");
      })
      .finally(() => {
        if (alive) wait("");
      });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (end.current) end.current.scrollTop = end.current.scrollHeight;
  }, [chat, steps, busy, warning, sessions]);
  function change(value) {
    set(value);
    allow(false);
    share(false);
    warn("");
  }
  function select(record) {
    setLogs((l) => ({ ...l, current: record, dirty: false }));
    list(null);
    search("");
    confirm(null);
    change("");
    setSteps([]);
  }
  async function view(id) {
    wait("Loading…");
    warn("");
    confirm(null);
    try {
      if (id) select(await chats.read(id));
      else {
        list(await chats.list());
        search("");
      }
    } catch {
      warn("Could not load chats. Please try again.");
    } finally {
      wait("");
    }
  }
  async function remove() {
    wait("Deleting…");
    warn("");
    try {
      await chats.remove(deleting);
      const left = sessions.filter((s) => s.id !== deleting.id);
      list(left);
      if (chat?.id === deleting.id) {
        change("");
        setLogs((l) => ({ ...l, current: newChat() }));
      }
      confirm(null);
    } catch {
      warn("Could not delete this chat. Reopen history and try again.");
    } finally {
      wait("");
    }
  }
  async function save(next) {
    wait("Saving…");
    try {
      const record = await chats.write(next);
      setLogs((l) => ({ ...l, current: record, dirty: false }));
    } catch {
      setLogs((l) => ({ ...l, current: next, dirty: true }));
    } finally {
      wait("");
    }
  }
  async function ask(e) {
    e.preventDefault();
    if (disabled || active.current) return;
    const text = message.trim(),
      ctrl = new AbortController(),
      trace = [];
    active.current = ctrl;
    setSteps([]);
    warn("");
    wait("Thinking…");
    try {
      const result = await chatTurn({
        chat,
        store,
        live,
        message: text,
        context,
        consent,
        selected: month,
        date: today(),
        rows,
        budgets,
        signal: ctrl.signal,
        trace: (s) => {
          trace.push(s);
          setSteps([...trace]);
        },
      });
      ctrl.signal.throwIfAborted();
      if (result.limited || Number.isInteger(result.remaining)) {
        const until = result.limited
          ? Date.now() + result.retryAfter * 1000
          : result.remaining === 0
            ? Date.parse(result.resetAt) || 0
            : 0;
        setLogs((l) => ({ ...l, quota: result.remaining, pause: until }));
        if (result.limited) {
          const reasons = {
            account: "Your five daily Gemini questions are used up.",
            project: "The shared Gemini limit has been reached.",
            minute: "Gemini is busy.",
            provider: "Gemini temporarily limited requests.",
          };
          warn(
            (reasons[result.limited] || "Gemini limit reached.") +
              " Ledger and history tools still work."
          );
          return;
        }
      }
      const next = appendTurn(chat, {
        question: text,
        answer: result.text,
        kind: result.kind,
        simulated: !!result.simulated,
        anchor: result.anchor || "",
        trace: result.steps?.map((s) => "Sample · " + s) || trace,
        drafts: result.drafts || (result.draft ? [result.draft] : []),
        reminder: result.reminder,
      });
      change("");
      await save(next);
    } catch (err) {
      warn(
        err.message === "private"
          ? "Possible private information. Nothing was sent."
          : ctrl.signal.aborted
            ? "Stopped. No records changed."
            : "Could not complete the request. Try again or ask about your ledger."
      );
    } finally {
      wait("");
      active.current = null;
    }
  }
  const history = chat?.turns || [];
  return (
    <Dialog title="Assistant" close={close} busy={locked}>
      <form className="chat" onSubmit={sessions ? (e) => e.preventDefault() : ask}>
        <div className="chat-status">
          <button
            className="plain"
            type="button"
            disabled={locked || dirty}
            onClick={() => {
              if (sessions) {
                list(null);
                confirm(null);
                warn("");
              } else view();
            }}
          >
            {sessions ? (
              <>
                <ChevronLeft />
                Back
              </>
            ) : (
              <>
                <History />
                Chats
              </>
            )}
          </button>
          <b>{sessions ? "Chat history" : history.length ? chat.title : ""}</b>
          <button
            className="plain"
            type="button"
            disabled={locked || dirty}
            onClick={() => select(newChat())}
          >
            <Plus />
            New chat
          </button>
        </div>
        {sessions ? (
          <div className="chat-list">
            <input
              placeholder="Search by title…"
              aria-label="Search chats"
              value={filter}
              onChange={(e) => {
                search(e.target.value);
                confirm(null);
              }}
            />
            {sessions
              .filter((s) => s.title.toLowerCase().includes(filter.toLowerCase().trim()))
              .map((s) => (
                <div key={s.id} className="chat-item">
                  {deleting?.id === s.id ? (
                    <>
                      <span>Delete “{s.title}” and its messages?</span>
                      <button
                        className="plain"
                        type="button"
                        disabled={locked}
                        onClick={() => confirm(null)}
                      >
                        Cancel
                      </button>
                      <button className="danger" type="button" disabled={locked} onClick={remove}>
                        Delete
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" disabled={locked} onClick={() => view(s.id)}>
                        <b>{s.title}</b>
                        <small>{new Date(s.updated).toLocaleString("en-GB")}</small>
                      </button>
                      <button
                        type="button"
                        className="icon"
                        aria-label={"Delete chat " + s.title}
                        disabled={locked}
                        onClick={() => confirm(s)}
                      >
                        <Trash2 />
                      </button>
                    </>
                  )}
                </div>
              ))}
            {!sessions.some((s) => s.title.toLowerCase().includes(filter.toLowerCase().trim())) && (
              <p>{sessions.length ? "No matching chats." : "No saved chats yet."}</p>
            )}
          </div>
        ) : (
          <>
            <div className="chat-info">
              <span>
                {store.cloud ? "Private cloud history" : "Device history"} · {monthLabel(month)}
              </span>
              {Number.isInteger(quota) && (
                <span>{quota} of 5 Gemini questions left · Resets at midnight WIB</span>
              )}
            </div>
            <div className="chat-history" role="log" aria-label="Conversation" ref={end}>
              {!history.length && !busy && (
                <div className="helper-intro">
                  <Sparkles />
                  <b>How can I help?</b>
                  <p>
                    Ask about your spending, find an earlier message, or chat about something else.
                    On-device rules keep your ledger out of Gemini.
                  </p>
                </div>
              )}
              {history.map((turn, i) => (
                <Transcript
                  key={i}
                  turn={turn}
                  review={review}
                  remind={remind}
                  busy={locked || dirty}
                />
              ))}
              {busy && (
                <small role="status">{busy === "Thinking…" ? steps.at(-1) || busy : busy}</small>
              )}
            </div>
            {chat?.memory.covered > 0 && (
              <small className="chat-memory">
                First {chat.memory.covered} exchanges summarized · Original messages kept
              </small>
            )}
            <div className="examples">
              {choices.map((s) => (
                <button key={s} type="button" disabled={locked} onClick={() => change(s)}>
                  {s}
                </button>
              ))}
            </div>
            {general && (!live || store.cloud) && (
              <div className="chat-note">
                <small>
                  {live
                    ? "Gemini Free · Google may review messages. Exclude personal or confidential details."
                    : "Local simulation · Gemini is offline"}
                </small>
                {!!pairs.length && (
                  <>
                    <label className="inline">
                      <input
                        type="checkbox"
                        disabled={locked}
                        checked={context}
                        onChange={(e) => {
                          share(e.target.checked);
                          allow(false);
                        }}
                      />
                      Include general context from this chat
                    </label>
                    {context && (
                      <details>
                        <summary>Preview context</summary>
                        {pairs.map((p, i) => (
                          <p key={i}>
                            {p.question}
                            <br />
                            {p.answer}
                          </p>
                        ))}
                      </details>
                    )}
                  </>
                )}
                <label className="inline">
                  <input
                    type="checkbox"
                    disabled={locked}
                    checked={consent}
                    onChange={(e) => allow(e.target.checked)}
                  />
                  This message and selected context contain no private information
                </label>
              </div>
            )}
            {remote && !store.cloud && (
              <small>
                Sign in with Google via Device for Gemini chat. Ledger tools work offline.
              </small>
            )}
            {kind === "private" && (
              <small role="alert">
                Possible private information. Nothing was sent. Remove the sensitive details.
              </small>
            )}
            {(kind === "ledger" || kind === "history") && (
              <small className="chat-route">
                <ShieldCheck size={14} />
                {sources[kind]} · No Gemini request
              </small>
            )}
            {kind === "demo" && <small>Gemini demo · Fictional data only</small>}
            {limited && <small>Try again after {new Date(pause).toLocaleString("en-GB")}</small>}
            <div className="inline">
              <input
                maxLength={500}
                aria-label="Ask the assistant"
                value={message}
                disabled={locked || dirty || !chat}
                placeholder="Ask anything…"
                onChange={(e) => change(e.target.value)}
              />
              <button className="primary" disabled={disabled} aria-label="Send question">
                {remote ? <Sparkles /> : <ArrowUp />}
              </button>
            </div>
            {busy === "Thinking…" && (
              <button type="button" className="danger" onClick={() => active.current?.abort()}>
                Stop
              </button>
            )}
          </>
        )}
        {warning && <small role="alert">{warning}</small>}
        {dirty && !saving && (
          <div role="alert">
            Chat not saved. Check your connection. If another device edited this chat, reopen the
            latest version.
            <button className="plain" disabled={locked} type="button" onClick={() => save(chat)}>
              Retry save
            </button>
            <button className="plain" disabled={locked} type="button" onClick={() => view(chat.id)}>
              Reload saved chat
            </button>
          </div>
        )}
      </form>
    </Dialog>
  );
}
