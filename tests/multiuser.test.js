import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { handler } from "../supabase/functions/assistant/handler.js";
import { cloudLedger } from "../src/cloud.js";
import { notifier, pushURL } from "../supabase/functions/notify/handler.js";
import { generateRequestDetails, generateVAPIDKeys } from "web-push";
import { randomBytes } from "node:crypto";
import { reminders } from "../src/notifications.js";
const a = "00000000-0000-4000-8000-000000000001",
  b = "00000000-0000-4000-8000-000000000002";
test("Postgres reservations, per-user isolation, shared limits and push ownership", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create schema auth;create schema storage;
 create role service_role; create role authenticated;create role anon;
 create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.uid')::uuid $$;
 create table auth.users(id uuid primary key);insert into auth.users values ('${a}'),('${b}');
 create table storage.buckets(id text,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);`);
    for (const migration of ["1_monetary_note", "2_demo_quota", "3_push"])
      await db.exec(await readFile("supabase/migrations/20261213000" + migration + ".sql", "utf8"));
    const claim = async (id, first = true) =>
      (await db.query("select public.mn_claim_demo($1,$2) q", [id, first])).rows[0].q;
    await db.exec("set role authenticated");
    await assert.rejects(claim(a), /permission denied/);
    await assert.rejects(db.query("select * from mn_private.demo_calls"), /permission denied/);
    await db.exec("reset role;set role service_role");
    const many = await Promise.all(Array.from({ length: 8 }, () => claim(a)));
    assert.equal(many.filter((q) => !q.limited).length, 5);
    assert.equal(many[5].limited, "account");
    assert.equal((await claim(b)).remaining, 4);
    assert.equal((await claim(b, false)).remaining, 4);
    for (let i = 0; i < 8; i++) await claim(b, false);
    assert.equal((await claim(b)).limited, "minute");
    await db.exec(
      "reset role;truncate mn_private.demo_calls;insert into mn_private.demo_calls select now(),'" +
        a +
        "',false from generate_series(1,450)"
    );
    assert.equal((await claim(b)).limited, "project");
    await db.exec("update mn_private.demo_calls set at_time=now()-interval '3 days'");
    assert.equal((await claim(a)).remaining, 4);
    await db.exec(`set role authenticated;set test.uid='${a}';
 insert into public.mn_budgets values ('${a}',to_char(now() at time zone 'UTC','YYYY-MM'),100);
 insert into public.mn_entries(owner,id,day,kind,amount,description,category,created) values ('${a}','${b}',(now() at time zone 'UTC')::date,'expense',80,'sample','Other',0);`);
    const push = (keys) =>
      db.query(
        "select public.mn_set_push('https://fcm.googleapis.com/test',$1,'UTC',(now() at time zone 'UTC')::time,true)",
        [keys]
      );
    const keys = { auth: "a".repeat(22), p256dh: "b".repeat(87) };
    await push(keys);
    await assert.rejects(db.query("select * from public.mn_due_push()"), /permission denied/);
    await db.exec("set test.uid='" + b + "'");
    await assert.rejects(push(keys), /Subscription unavailable/);
    await push(null);
    await db.exec("reset role;set role service_role");
    const due = async () =>
      (await db.query("select * from public.mn_due_push()")).rows.map((r) => r.kind);
    assert.deepEqual(await due(), ["budget80"]);
    assert.deepEqual(await due(), ["daily"]);
    assert.deepEqual(await due(), []);
    await db.exec("reset role;update public.mn_entries set amount=101");
    assert.deepEqual(await due(), ["budget100"]);
    await db.exec("set role authenticated;set test.uid='" + a + "'");
    await push(null);
    await db.exec("reset role");
    assert.equal((await db.query("select * from mn_private.push_devices")).rows.length, 0);
  } finally {
    await db.close();
  }
});

test("multiuser mode accepts verified Google users and stops before Gemini on quota failure", async () => {
  const env = {
    MN_ORIGIN: "https://app.invalid",
    MN_ACCESS_MODE: "google",
    SUPABASE_URL: "https://db.invalid",
    SUPABASE_ANON_KEY: "a",
    SUPABASE_SERVICE_ROLE_KEY: "s",
    GEMINI_API_KEY: "g",
    GEMINI_MODEL: "m",
  };
  let calls = 0,
    limit = "account",
    claims = [],
    who = b,
    provider = "google";
  const run = handler(
    (k) => env[k],
    async (url, opts) => {
      if (url.endsWith("/user"))
        return Response.json({ id: who, email_confirmed_at: "yes", app_metadata: { provider } });
      if (url.endsWith("mn_claim_demo")) {
        claims.push(JSON.parse(opts.body));
        if (limit === "offline") return new Response(null, { status: 503 });
        return Response.json({ limited: limit, remaining: 0, retryAfter: 88 });
      }
      calls++;
      return new Response(null, { status: 429, headers: { "retry-after": "42" } });
    }
  );
  const send = () =>
    run(
      new Request("https://fn.invalid", {
        method: "POST",
        headers: { origin: env.MN_ORIGIN, authorization: "Bearer fake" },
        body: '{"demo":"budget"}',
      })
    );
  assert.equal((await send()).status, 429);
  assert.equal(calls, 0);
  assert.equal(claims[0].p_owner, b);
  limit = "offline";
  assert.equal((await send()).status, 503);
  assert.equal(calls, 0);
  limit = null;
  who = a;
  const rate = await send();
  assert.equal(rate.headers.get("retry-after"), "42");
  assert.equal(calls, 1);
  const store = cloudLedger(
    { storage: { from() {} }, functions: { invoke: () => ({ error: { context: rate } }) } },
    a
  );
  assert.deepEqual(await store.runDemo("budget"), {
    limited: "provider",
    remaining: 0,
    retryAfter: 42,
  });
  provider = "email";
  assert.equal((await send()).status, 403);
  assert.equal(calls, 1);
});

test("in-app reminders respect time, budget thresholds and opt-in", () => {
  const data = {
    rows: [{ date: "2026-12-01", amount: 80, type: "expense" }],
    budgets: { "2026-12": 100 },
  };
  const check = (prefs, time = "20:00") =>
    reminders(data, prefs, "2026-12-13", time).map((e) => e.id);
  assert.deepEqual(check({}), []);
  const prefs = { daily: true, budget: true, time: "20:00" };
  assert.deepEqual(check(prefs, "19:59"), ["2026-12-80"]);
  data.rows[0].amount = 100;
  assert.deepEqual(check(prefs), ["2026-12-13-daily", "2026-12-100"]);
});

test("scheduled push signs and encrypts generic alerts, refuses unknown endpoints, expires gone devices", async () => {
  const vapid = generateVAPIDKeys();
  const env = {
    MN_PUSH_CRON: "x".repeat(45),
    SUPABASE_URL: "https://db.invalid",
    SUPABASE_SERVICE_ROLE_KEY: "secret",
    VAPID_SUBJECT: "mailto:demo@example.com",
    VAPID_PRIVATE_KEY: vapid.privateKey,
    VAPID_PUBLIC_KEY: vapid.publicKey,
  };
  const credentials = {
    auth: randomBytes(16).toString("base64url"),
    p256dh: generateVAPIDKeys().publicKey,
  };
  const destinations = [
    "https://fcm.googleapis.com/example",
    "https://web.push.apple.com/example",
    "https://example.invalid",
  ];
  assert.throws(() => pushURL("https://fcm.googleapis.com.evil.invalid/push"));
  let expired = 0,
    signed = 0;
  const send = notifier(
    (k) => env[k],
    generateRequestDetails,
    async (url, opts) => {
      if (url.endsWith("mn_due_push"))
        return Response.json(
          destinations.map((destination) => ({ destination, credentials, kind: "daily" }))
        );
      if (url.endsWith("mn_expire_push")) {
        expired++;
        return new Response(null, { status: 204 });
      }
      assert.equal(opts.redirect, "error");
      assert(!Buffer.from(opts.body).includes("daily"));
      signed++;
      return new Response(null, { status: url.includes("apple") ? 410 : 201 });
    }
  );
  assert.equal((await send(new Request("https://test.invalid"))).status, 401);
  const res = await send(
    new Request("https://test.invalid", {
      method: "POST",
      headers: { authorization: "Bearer " + env.MN_PUSH_CRON },
    })
  );
  assert.deepEqual(await res.json(), { sent: 1, expired: 1, failed: 1 });
  assert.equal(signed, 2);
  assert.equal(expired, 1);
});
