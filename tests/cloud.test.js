import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { cloudLedger } from "../src/cloud.js";

test("Supabase adapter uses private paths, preserves revisions and cleans up a rejected replacement", async () => {
  const owner = crypto.randomUUID();
  const row = {
    id: crypto.randomUUID(),
    date: "2026-12-04",
    created: 123,
    desc: "Lunch",
    amount: 35000,
    type: "expense",
    category: "Food & drink",
  };
  let record,
    removed = [],
    uploads = [],
    seen = [];
  const fetch = async (input, options) => {
    const req = new Request(input, options);
    const url = new URL(req.url);
    seen.push([req.method, url.pathname]);
    if (url.pathname.includes("/storage/")) {
      if (req.method === "POST") uploads.push(url.pathname);
      if (req.method === "DELETE") removed.push(...(await req.json()).prefixes);
      if (req.method === "GET")
        return new Response("fixture", { headers: { "Content-Type": "image/jpeg" } });
      return Response.json({});
    }
    if (url.pathname.includes("mn_budgets"))
      return Response.json([{ month: "2026-12", amount: 300000 }]);
    if (req.method === "POST") {
      record = { ...(await req.json()), revision: crypto.randomUUID() };
      return Response.json({ id: row.id });
    }
    assert.equal(url.searchParams.get("owner"), "eq." + owner);
    if (req.method === "GET") return Response.json([record]);
    assert.equal(url.searchParams.get("revision"), "eq." + record.revision);
    if (req.method === "PATCH")
      return Response.json({ message: "Changed in another tab" }, { status: 409 });
    if (req.method === "DELETE") return Response.json({ id: record.id });
    throw Error("Unexpected operation");
  };
  const api = createClient("https://mock.invalid", "test-public", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch },
  });
  const ledger = cloudLedger(api, owner);
  const jpeg = new Blob(["fixture"], { type: "image/jpeg" });
  await ledger.saveRow(row, jpeg);
  assert.equal(record.owner, owner);
  assert.ok(record.photo_path.startsWith(owner + "/"));
  const data = await ledger.load();
  assert.equal(data.budgets["2026-12"], 300000);
  assert.equal(await (await ledger.getPhoto(data.rows[0])).text(), "fixture");
  assert(seen.some(([method, path]) => method === "GET" && path.includes("mn-receipts/" + owner)));
  await assert.rejects(ledger.saveRow(row, jpeg, data.rows[0]));
  assert.equal(uploads.length, 2);
  assert.equal(removed.length, 1);
  assert.notEqual(removed[0], record.photo_path);
  await ledger.removeRow(data.rows[0]);
  assert.equal(removed[1], record.photo_path);
});

test("Gemini transport accepts only a sample ID, never ledger data", async () => {
  const requests = [];
  const ledger = cloudLedger(
    {
      storage: { from() {} },
      functions: {
        invoke(name, { body }) {
          requests.push([name, body]);
          return { data: {} };
        },
      },
    },
    "owner"
  );
  await assert.rejects(ledger.runDemo({ demo: "compare", message: "private" }));
  await ledger.runDemo("budget");
  assert.deepEqual(requests, [["assistant", { demo: "budget" }]]);
});
