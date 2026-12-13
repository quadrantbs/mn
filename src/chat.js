import { restrictedText } from "../supabase/functions/_shared/general.js";
import { generalTurn, privateTurn, isLedgerMessage } from "./conversation.js";

export function newChat() {
  return {
    id: crypto.randomUUID(),
    title: "New chat",
    updated: Date.now(),
    revision: 0,
    turns: [],
    memory: { covered: 0, ledger: "", general: "" },
  };
}

const blockSize = 5;
const clip = (s, n) => s.trim().replace(/\s+/g, " ").slice(0, n);
const canShare = (t) =>
  t.kind === "general" && !t.simulated && !restrictedText(t.question) && !restrictedText(t.answer);
const periodFollow =
  /^(?:(?:kalau|kalo|dan|what about|how about) )?(?:bulan lalu|last month|bulan ini|this month|hari ini|today)[?.! ]*$/i;
const recall =
  /^(?:(?:tolong |coba )?(?:cari(?:kan)?|lihat|buka|tampilkan|cek|ringkas|rangkum|search|find|show|summarize)\s+)?(?:riwayat(?: (?:chat|percakapan))?|history(?: chat)?|chat history|chat (?:tadi|sebelumnya|tentang)|pesan (?:tadi|sebelumnya)|obrolan (?:tadi|sebelumnya)|percakapan (?:tadi|sebelumnya)|last (?:question|message)|previous (?:question|message)|(?:apa )?(?:tadi )?(?:aku|saya) (?:tadi )?(?:tanya|nanya|bilang) apa|what did i (?:ask|say))(?:\s+(?:tentang |soal |about |for )?(.+?))?[?.! ]*$/i;
function digest(previous, turns) {
  const lines = turns.map((t) => {
    const topic = clip(t.question, 80);
    const lead = t.answer.split(/(?<=[.!?])\s+/).find((s) => s.length > 16) || t.answer;
    const note = t.drafts?.length ? "Drafts: " + t.drafts.length : clip(lead, 125);
    return topic + " → " + note;
  });
  if (!lines.length) return previous;
  const all = [...new Set([...previous.split("\n").filter(Boolean), ...lines])];
  // Keep the opening topic and recent topics within a fixed context budget.
  return (all.length > 7 ? [all[0], ...all.slice(-6)] : all).join("\n");
}
function compact(memory, turns) {
  if (turns.length - memory.covered < blockSize) return memory;
  const batch = turns.slice(memory.covered);
  const ledger = batch.filter((t) => t.kind === "ledger");
  return {
    covered: turns.length,
    ledger: digest(memory.ledger, ledger),
    general: digest(memory.general, batch.filter(canShare)),
    anchor: ledger.findLast((t) => t.anchor)?.anchor || memory.anchor || "",
  };
}
export function appendTurn(chat, turn) {
  const turns = [...chat.turns, turn];
  return {
    ...chat,
    title: chat.turns.length ? chat.title : clip(turn.question, 96),
    updated: Date.now(),
    turns,
    memory: compact(chat.memory, turns),
  };
}

// The server accepts at most three pairs. A compacted general summary takes
// one slot. Never copy private replies, history results or demo turns.
export function shareableContext(chat) {
  const { memory, turns } = chat;
  const pairs = [];
  if (memory.general && !restrictedText(memory.general)) {
    pairs.push({
      question: "What general topics have we discussed so far?",
      answer: memory.general,
    });
  }
  const recent = turns
    .slice(memory.covered)
    .filter(canShare)
    .slice(-(3 - pairs.length));
  return pairs.concat(recent.map(({ question, answer }) => ({ question, answer })));
}
function anchor(chat) {
  return (
    chat.turns.slice(chat.memory.covered).findLast((t) => t.kind === "ledger" && t.anchor)
      ?.anchor || chat.memory.anchor
  );
}
export function routeChat(message) {
  const text = message.trim();
  if (!text) return "idle";
  if (/^(?:riwayat|history) (?:transaksi|transactions?)\b/i.test(text)) return "ledger";
  if (
    recall.test(text) ||
    /^(?:cari|search|find) chat\b/i.test(text) ||
    /\b(?:riwayat chat|chat history|chat sebelumnya|pernah (?:bilang|tanya|bahas)|kita (?:tadi )?bahas apa)\b/i.test(
      text
    )
  )
    return "history";
  if (/^demo (?:budget|compare)$/i.test(text)) return "demo";
  if (periodFollow.test(text) || isLedgerMessage(text)) return "ledger";
  if (restrictedText(text)) return "private";
  return "general";
}
export function recallHistory(chat, message, trace) {
  const keyword = (
    message.match(recall)?.[1] ?? message.replace(/^(?:cari|search|find) chat\s*/i, "")
  )
    .replace(/[?!.]+$/, "")
    .trim()
    .toLowerCase();
  trace("Search chat history");
  const turns = chat.turns.filter(
    (t) => t.kind !== "history" && (t.question + " " + t.answer).toLowerCase().includes(keyword)
  );
  if (!turns.length) return "Tidak ada pesan yang cocok di sesi ini.";
  if (!keyword && /ringkas|rangkum|summarize/i.test(message)) {
    trace("Read session summary");
    const { ledger, general, covered } = chat.memory;
    return (
      [
        ledger,
        general,
        ...chat.turns
          .slice(covered)
          .filter((t) => t.kind !== "history")
          .map((t) => clip(t.question, 80) + " → " + clip(t.answer, 125)),
      ]
        .filter(Boolean)
        .join("\n") || "Belum ada ringkasan untuk sesi ini."
    );
  }
  return turns
    .slice(-5)
    .reverse()
    .map((t) => "“" + clip(t.question, 140) + "”\n" + clip(t.answer, 360))
    .join("\n\n");
}

export async function chatTurn({ chat, store, live, context, consent, ...options }) {
  const { message, trace, signal } = options;
  signal.throwIfAborted();
  const kind = routeChat(message);
  if (kind === "history") return { kind, text: recallHistory(chat, message, trace) };
  if (kind === "private" || kind === "idle") throw Error("private");
  if (kind === "demo") {
    if (!store.cloud) throw Error("signin");
    return { ...(await store.runDemo(message.toLowerCase().split(" ")[1], signal)), kind };
  }
  if (kind === "general") {
    if (live && !store.cloud) throw Error("signin");
    const response = await generalTurn({
      message,
      consent,
      context,
      history: context ? shareableContext(chat) : [],
      signal,
      send: live ? store.chat : undefined,
    });
    const { text, simulated, limited, retryAfter, remaining, resetAt } = response;
    return { kind, text, simulated, limited, retryAfter, remaining, resetAt };
  }
  const follow = periodFollow.test(message);
  const previous = follow && anchor(chat);
  if (follow) {
    trace("Read chat history");
    if (!previous)
      return { kind, text: "Belum ada pencarian atau rekap di sesi ini. Coba “Cari kopi”." };
  }
  const recorded = [];
  const request = message.replace(
    /^(?:riwayat|history) (?:transaksi|transactions?)\s*/i,
    "Rekap transaksi "
  );
  const result = await privateTurn(
    {
      ...options,
      message: request,
      trace: (s) => {
        trace(s);
        recorded.push(s);
      },
    },
    previous
  );
  const repeatable =
    recorded.length &&
    !result.draft &&
    !result.drafts &&
    !result.reminder &&
    !/ingatkan|ingetin|remind/i.test(message);
  return { ...result, kind, anchor: repeatable ? previous || message : "" };
}
