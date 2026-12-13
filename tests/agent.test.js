import test from "node:test";
import assert from "node:assert/strict";
import { runAgent } from "../src/agent.js";
import { handler } from "../supabase/functions/assistant/handler.js";
import { csvRows, statementRows, previewRows } from "../src/statements.js";

const rows = [
  {
    date: "2026-12-08",
    type: "expense",
    amount: 80000,
    desc: "Kopi",
    category: "Food & drink",
    photo: true,
    path: "secret",
  },
  { date: "2026-11-12", type: "expense", amount: 30000, desc: "Meal", category: "Food & drink" },
  { date: "2026-12-03", type: "expense", amount: 10000, desc: "Bus", category: "Transport" },
];
function run(message, options = {}) {
  return runAgent({
    message,
    rows,
    budgets: {},
    date: "2026-12-13",
    selected: "2026-12",
    trace: () => {},
    signal: new AbortController().signal,
    ...options,
  });
}
test("local investigation looks up the category with the largest change", async () => {
  const steps = [];
  const result = await run("Kenapa pengeluaran naik?", { trace: (s) => steps.push(s) });
  assert.equal(steps.length, 2);
  assert.match(steps[1], /Food & drink/);
  assert.match(result.text, /Kopi/);
  assert.match(result.text, /Rp60.000/);
  assert.match((await run("Berapa pengeluaran makan?")).text, /80.000/);
});
test("an over-budget investigation compares periods only when needed", async () => {
  const steps = [];
  const check = (amount) =>
    run("Sisa anggaran bulan ini?", {
      budgets: { "2026-12": amount },
      trace: (s) => steps.push(s),
    });
  assert.match((await check(120000)).text, /Rp30.000/);
  assert.equal(steps.length, 1);
  assert.match((await check(70000)).text, /Food & drink/);
  assert.equal(steps.length, 3);
});
test("distinguishes quantities from rupiah, avoids ambiguous drafts and respects explicit periods", async () => {
  const { draft } = await run("Beli 2 kopi 50 ribu");
  assert.equal(draft.amount, 50000);
  assert.match(draft.desc, /2 kopi/);
  assert.equal((await run("beli teh 50rb dan kopi 60rb")).draft, undefined);
  assert.match((await run("rekap tahun 2025")).text, /2025.*0 transaksi/);
  assert.match((await run("rekap tahun 2026")).text, /2026.*3 transaksi/);
});
test("draft is a proposal only", async () => {
  const { draft } = await run("Tadi beli bensin 50 ribu.");
  assert.equal(draft.amount, 50000);
  assert.equal(draft.category, "Transport");
  assert.equal(draft.type, "expense");
  assert.equal(rows.length, 3);
});
test("real questions never call cloud tools or read photos", async () => {
  const sent = [];
  const store = { runDemo: (...args) => sent.push(args), getPhoto: (...args) => sent.push(args) };
  const answer = await run("Kenapa pengeluaran naik? Cek foto struk.", { store, online: true });
  assert.match(answer.text, /Kopi/);
  assert.deepEqual(sent, []);
  await assert.rejects(run("test", { signal: AbortSignal.abort() }), /abort/i);
});
test("edge handler checks origin and identity before calling Gemini", async () => {
  const env = {
    MN_ORIGIN: "https://app.invalid",
    SUPABASE_ANON_KEY: "public",
    SUPABASE_URL: "https://local.invalid",
    MN_OWNER_ID: "owner",
    SUPABASE_SERVICE_ROLE_KEY: "server",
    GEMINI_MODEL: "test",
    GEMINI_API_KEY: "fake",
  };
  let user = "other",
    actions = [{ tool: "compare" }, { tool: "entries" }, { tool: "answer", text: "Sample" }],
    calls = 0;
  const handle = handler(
    (name) => env[name],
    async (url, options) => {
      if (url.endsWith("/auth/v1/user"))
        return Response.json({
          id: user,
          email_confirmed_at: "today",
          app_metadata: { provider: "google" },
        });
      if (url.endsWith("mn_claim_demo")) return Response.json({ limited: null, remaining: 4 });
      calls++;
      assert(!options.body.includes("fake"));
      assert(!options.body.includes("private"));
      assert(!options.body.includes("owner"));
      return Response.json({
        candidates: [
          {
            content: { parts: [{ text: JSON.stringify(actions.shift()) }] },
          },
        ],
      });
    }
  );
  const req = (origin = env.MN_ORIGIN, authorization = "Bearer mock", body = { demo: "compare" }) =>
    new Request("https://local.invalid", {
      method: "POST",
      headers: { origin, authorization },
      body: JSON.stringify(body),
    });
  assert.equal((await handle(req("https://unrelated.invalid"))).status, 403);
  const options = (origin) =>
    handle(
      new Request("https://local.invalid", { method: "OPTIONS", headers: origin ? { origin } : {} })
    );
  assert.equal((await options()).status, 403);
  assert.equal((await options("https://mn.invalid")).status, 403);
  env.MN_WEB_ORIGIN = "https://mn.invalid";
  for (const origin of [env.MN_ORIGIN, env.MN_WEB_ORIGIN]) {
    const preflight = await options(origin);
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), origin);
  }
  assert.equal((await options("https://mn.invalid.example.org")).status, 403);
  assert.equal((await options("null")).status, 403);
  assert.equal((await handle(req(undefined, ""))).status, 401);
  assert.equal((await handle(req())).status, 403);
  assert.equal(calls, 0);
  user = "owner";
  const invoke = (body) => handle(req(undefined, undefined, body));
  for (const body of [
    { message: "private" },
    { demo: "budget", image: "private" },
    { demo: "compare", observations: [] },
    { demo: "__proto__" },
    { demo: "constructor" },
    { demo: ["compare"] },
    null,
  ])
    assert.equal((await invoke(body)).status, 400);
  assert.equal(calls, 0);
  assert.deepEqual(await (await handle(req())).json(), {
    text: "Sample",
    remaining: 4,
    steps: ["compare", "entries"],
  });
  assert.equal(calls, 3);
  actions = [{ tool: "summary" }, { tool: "summary" }];
  assert.equal((await invoke({ demo: "budget" })).status, 502);
  assert.equal(calls, 5);
  actions = [{ tool: "draft" }];
  assert.equal((await handle(req())).status, 502);
  actions = [
    { tool: "summary" },
    { tool: "compare" },
    { tool: "entries" },
    { tool: "answer", text: "Late" },
  ];
  assert.equal((await handle(req())).status, 502);
  assert.equal(actions.length, 1);
});
test("conservative Jago parsing flags transfers, duplicates, unsigned and invalid dates", () => {
  const list = statementRows([
    "01 Des 2026 KOPI -Rp 15.000,00 3.000.000",
    "2026-12-02 Gaji + 2,000,000.00",
    "03/12/2026 Unsigned 200.000",
    "31/02/2026 invalid + 400",
  ]);
  assert.equal(list[0].amount, 15000);
  assert.equal(list[1].amount, 2000000);
  assert.equal(list[1].type, "income");
  assert.equal(list[2], null);
  assert.equal(list[3], null);
  const csv = csvRows(
    "Tanggal;Keterangan;Debit;Kredit\n01/12/2026;Kopi;15000;\n02/12/2026;Transfer antar kantong;;1000"
  );
  const preview = previewRows(csv, [list[0]]);
  assert.equal(preview[0].reason, "Possible duplicate");
  assert(!preview[1].include);
});
