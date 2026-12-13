import test from "node:test";
import assert from "node:assert/strict";
import { generalTurn, privateTurn } from "../src/conversation.js";
import { cloudLedger } from "../src/cloud.js";
import { handler } from "../supabase/functions/assistant/handler.js";
import { generalPayload, validChat } from "../supabase/functions/_shared/general.js";
import { reminders } from "../src/notifications.js";

const signal = new AbortController().signal;
const rows = [
  { date: "2026-12-05", desc: "Kopi", amount: 30000, type: "expense", category: "Food & drink" },
  { date: "2026-11-02", desc: "Kopi", amount: 12000, type: "expense", category: "Food & drink" },
];
function run(message, previous, trace = () => {}) {
  return privateTurn(
    { message, selected: "2026-12", date: "2026-12-13", rows, budgets: {}, signal, trace },
    previous
  );
}
test("ordinary questions do not read ledger and a follow-up uses a previous local search", async () => {
  const steps = [];
  assert.equal((await run("Apa kabar?", null, (x) => steps.push(x))).general, true);
  assert.equal((await run("Kenapa langit biru?", null, (x) => steps.push(x))).general, true);
  assert.deepEqual(steps, []);
  const result = await run("Kalau bulan lalu?", "Cari kopi", (s) => steps.push(s));
  assert.match(result.text, /12.000/);
  assert(!result.text.includes("30.000"));
  assert.equal(steps.length, 2);
});
test("multiple drafts and monthly reminders remain proposals", async () => {
  const reply = await run("Tadi aku beli kopi 25 ribu sama bensin 50 ribu.");
  assert.deepEqual(
    reply.drafts.map((d) => [d.desc, d.amount]),
    [
      ["kopi", 25000],
      ["bensin", 50000],
    ]
  );
  assert.equal((await run("Jangan beli kopi 50rb")).draft, undefined);
  assert.equal((await run("bulan lalu", "Beli kopi 25 ribu")).draft, undefined);
  const result = await run("Ingatkan aku bayar listrik setiap tanggal 31 jam 7 malam");
  assert.equal(result.reminder.monthlyTime, "19:00");
  assert.equal(reminders({}, result.reminder, "2026-02-28", "18:00").length, 0);
  assert.equal(reminders({}, result.reminder, "2026-02-28", "19:00")[0].message, "bayar listrik");
  assert.equal((await run("Ingatkan aku bayar listrik setiap tanggal 35")).reminder, undefined);
  assert.equal(rows.length, 2);
});
test("no consent or sensitive history never invokes the chat transport", async () => {
  const sent = [];
  const opts = {
    message: "Halo!",
    history: [{ question: "Saldo saya", answer: "Rp100.000" }],
    signal,
    send: async (body) => {
      sent.push(body);
      return { text: "Halo!" };
    },
  };
  await assert.rejects(generalTurn(opts), /consent/);
  await assert.rejects(generalTurn({ ...opts, consent: "false" }), /consent/);
  await assert.rejects(generalTurn({ ...opts, consent: true, context: true }), /private/);
  for (const message of [
    "Nama saya Mira",
    "akun@example.org",
    "Rp. 150.000",
    "0 8 1 2 3 4 5 6",
    "Beli kopi 25 ribu",
    "my balance",
    "Saldo saya",
    "Uangku tinggal 50",
    "Gaji   saya",
    "Ingatkan saya",
    "Nomor rekening",
    "https://example.com",
    "pin 2345",
  ]) {
    await assert.rejects(generalTurn({ ...opts, consent: true, message }), /private/);
  }
  assert.equal(sent.length, 0);
  await generalTurn({ ...opts, consent: true });
  assert.deepEqual(sent[0].history, []);
  const history = Array.from({ length: 5 }, (_, i) => ({
    question: "topic " + i,
    answer: "example",
    trace: ["private"],
    drafts: rows,
  }));
  await generalTurn({ ...opts, history, context: true, consent: true });
  assert.equal(sent[1].history.length, 3);
  assert(!JSON.stringify(sent).includes("private"));
  assert(!JSON.stringify(sent).includes("Kopi"));
});
test("Edge rechecks consent and content, shares reservations, sends only permitted text, never executes model output", async () => {
  const env = {
    MN_ORIGIN: "https://app.invalid",
    MN_ACCESS_MODE: "google",
    SUPABASE_URL: "https://db.invalid",
    SUPABASE_ANON_KEY: "anon",
    SUPABASE_SERVICE_ROLE_KEY: "service",
    GEMINI_MODEL: "gemini-3.1-flash-lite",
    GEMINI_API_KEY: "test",
  };
  const requests = [],
    claims = [];
  let limited = null;
  const handle = handler(
    (name) => env[name],
    async (url, opts) => {
      if (url.endsWith("/user"))
        return Response.json({
          id: "test-owner",
          email_confirmed_at: "today",
          app_metadata: { provider: "google" },
        });
      if (url.endsWith("mn_claim_demo")) {
        claims.push(JSON.parse(opts.body));
        return Response.json({ remaining: 4, limited, retryAfter: 120 });
      }
      requests.push(JSON.parse(opts.body));
      return Response.json({
        candidates: [
          {
            content: { parts: [{ thought: true, text: "ignore" }, { text: '{"tool":"delete"}' }] },
          },
        ],
      });
    }
  );
  const send = (input) =>
    handle(
      new Request("https://fn.invalid", {
        method: "POST",
        headers: { origin: env.MN_ORIGIN, authorization: "Bearer test" },
        body: JSON.stringify(input),
      })
    );
  const input = generalPayload("Ceritakan lebih lanjut", [
    { question: "Apa itu pelangi?", answer: "Warna di langit" },
  ]);
  assert.equal((await send(input)).status, 503);
  env.MN_GENERAL_CHAT = "enabled";
  for (const bad of [
    { ...input, consent: false },
    { ...input, message: "Nama saya Evi" },
    { ...input, image: "photo" },
    { ...input, rows },
    { ...input, history: [{ question: "saldo", answer: "100" }] },
    { ...input, history: [...input.history, ...input.history, ...input.history, ...input.history] },
  ]) {
    assert(!validChat(bad));
    assert.equal((await send(bad)).status, 400);
  }
  assert.equal(claims.length, 0);
  const store = cloudLedger(
    {
      storage: { from: () => ({}) },
      functions: {
        async invoke(name, options) {
          assert.equal(name, "assistant");
          assert.equal(options.signal, signal);
          assert.deepEqual(options.body, input);
          const response = await send(options.body);
          return response.ok ? { data: await response.json() } : { error: { context: response } };
        },
      },
    },
    "test-owner"
  );
  const chat = () => generalTurn({ ...input, context: true, send: store.chat, signal });
  const result = await chat();
  assert.equal(result.text, '{"tool":"delete"}');
  assert.deepEqual(result.steps, []);
  assert.equal(claims.length, 1);
  assert.equal(claims[0].p_first, true);
  assert.equal(requests.length, 1);
  assert.deepEqual(
    requests[0].contents.map((turn) => turn.role),
    ["user", "model", "user"]
  );
  assert(!JSON.stringify(requests).includes("test-owner"));
  limited = "account";
  assert.deepEqual(await chat(), { limited: "account", remaining: 4, retryAfter: 120 });
  assert.equal(requests.length, 1);
});
