import { test } from "node:test";
import assert from "node:assert/strict";
import { newChat, appendTurn, shareableContext, chatTurn, routeChat } from "../src/chat.js";
import { cloudChats } from "../src/chatStore.js";
import { createClient } from "@supabase/supabase-js";

const signal = new AbortController().signal;
function turn(kind, question, answer, fields = {}) {
  return { kind, question, answer, trace: [], drafts: [], ...fields };
}
function run(chat, message, config = {}) {
  return chatTurn({
    chat,
    message,
    store: {},
    live: true,
    signal,
    trace: () => {},
    rows: [],
    budgets: {},
    date: "2026-12-13",
    selected: "2026-12",
    ...config,
  });
}

test("compact only complete groups of five, search original turns and isolate general context", async () => {
  let chat = newChat();
  chat = appendTurn(chat, turn("general", "What is an aurora?", "Light in the sky."));
  chat = appendTurn(
    chat,
    turn("ledger", "Cari kopi", "Kopi pribadi Rp10.000", { anchor: "Cari kopi" })
  );
  chat = appendTurn(chat, turn("history", "Cari riwayat chat", "Kopi pribadi"));
  chat = appendTurn(chat, turn("demo", "Demo budget", "Example budget"));
  assert.equal(chat.memory.covered, 0);
  chat = appendTurn(chat, turn("general", "Hello", "Personal number 123456"));
  assert.equal(chat.memory.covered, 5);
  assert.match(chat.memory.ledger, /Kopi pribadi/);
  assert.match(chat.memory.general, /aurora/);
  chat = appendTurn(chat, turn("general", "What about colors?", "Often green."));
  const payloads = [];
  const store = {
    cloud: true,
    chat: async (body) => {
      payloads.push(body);
      return { text: "light", drafts: [{}], reminder: {} };
    },
  };
  await assert.rejects(run(chat, "And why?", { store }), /consent/);
  const answer = await run(chat, "And why?", { store, consent: true, context: true });
  assert.equal(answer.drafts, undefined);
  assert.equal(answer.reminder, undefined);
  assert.equal(payloads.length, 1);
  assert.equal(payloads[0].history.length, 2);
  assert.match(JSON.stringify(payloads), /aurora/);
  assert.doesNotMatch(JSON.stringify(payloads), /kopi|pribadi|budget|123456/i);
  await run(chat, "And why?", { store, consent: true });
  assert.deepEqual(payloads[1].history, []);
  for (let n = 7; n <= 15; n++) {
    chat = appendTurn(chat, turn("general", "Topic " + n, "Reply"));
    assert.equal(chat.memory.covered, Math.floor(n / 5) * 5);
  }
  assert.equal(chat.turns.length, 15);
  assert.match((await run(chat, "Cari riwayat chat aurora")).text, /aurora/);
  assert.match((await run(chat, "Kalau bulan lalu?")).text, /2026-11/);
  assert.match((await run(newChat(), "Cari riwayat chat aurora")).text, /Tidak ada/);
  assert.deepEqual(shareableContext(newChat()), []);
  assert.equal(payloads.length, 2);
});

test("single chat routes financial and history commands locally without consuming Gemini", async () => {
  const store = { cloud: true, chat: () => assert.fail("private data sent") };
  for (const message of [
    "Beli kopi 25 ribu",
    "Kenapa pengeluaran naik?",
    "Cari kopi",
    "Ringkas riwayat chat",
    "Kalau bulan lalu?",
    "Apa yang tersisa dari anggaran?",
    "Ingatkan aku setiap hari jam 8 malam",
    "Tadi aku tanya apa?",
  ]) {
    const result = await run(newChat(), message, { store, context: true, consent: true });
    assert.ok(["ledger", "history"].includes(result.kind), message);
  }
  for (const msg of ["Halo!", "Kenapa langit biru?", "How do rainbows form?", "Apa itu anggaran?"])
    assert.equal(routeChat(msg), "general", msg);
  await assert.rejects(run(newChat(), "Nama saya Sri", { store, consent: true }), /private/);
});

test("cloud history writes and deletes require owner and current revision", async () => {
  const owner = crypto.randomUUID();
  let row;
  const fetch = async (input, options) => {
    const req = new Request(input, options),
      url = new URL(req.url);
    assert.equal(url.pathname, "/rest/v1/mn_chats");
    if (req.method === "POST") {
      row = await req.json();
      assert.equal(row.owner, owner);
    } else {
      assert.equal(url.searchParams.get("owner"), "eq." + owner);
      if (req.method === "GET") return Response.json(url.searchParams.has("id") ? row : [row]);
      assert.equal(url.searchParams.get("id"), "eq." + row.id);
      if (url.searchParams.get("revision") !== "eq." + row.revision)
        return Response.json({ message: "stale" }, { status: 409 });
      if (req.method === "PATCH") Object.assign(row, await req.json());
      if (req.method === "DELETE") {
        const id = row.id;
        row = null;
        return Response.json({ id });
      }
    }
    return Response.json({ id: row.id });
  };
  const api = createClient("https://example.invalid", "synthetic", {
    global: { fetch },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const db = cloudChats(api, owner);
  const chat = await db.write(appendTurn(newChat(), turn("ledger", "Rekap", "OK")));
  assert.equal((await db.list()).length, 1);
  assert.equal((await db.read(chat.id)).turns.length, 1);
  const next = await db.write(appendTurn(chat, turn("history", "Riwayat", "OK")));
  await assert.rejects(db.write(chat));
  await assert.rejects(db.remove(chat));
  assert.equal(row.turns.length, 2);
  await db.remove(next);
  assert.equal(row, null);
});
