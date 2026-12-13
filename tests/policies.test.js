import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";

test("Postgres policies isolate owners across transactions, budgets and receipt paths", async () => {
  const db = new PGlite();
  try {
    const a = "00000000-0000-4000-8000-000000000001",
      b = "00000000-0000-4000-8000-000000000002";
    await db.exec(`
 create schema auth;
 create role authenticated;
 create role anon;
 create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.uid')::uuid $$;
 create table auth.users(id uuid primary key);
 insert into auth.users values ('${a}'),('${b}');
 create schema storage;
 create table storage.buckets(id text,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant usage on schema auth,storage to authenticated;
 grant select,insert,update,delete on storage.objects to authenticated;`);
    await db.exec(await readFile("supabase/migrations/202612130001_monetary_note.sql", "utf8"));
    await db.exec(await readFile("supabase/migrations/202612130004_chats.sql", "utf8"));
    const insert = `insert into public.mn_entries(owner,id,day,kind,amount,description,category,created,photo_path) values ('${a}','${a}',current_date,'expense',50000,'Test','Other',1,'${a}/${b}.jpg')`;
    await db.exec(
      `set role authenticated; set test.uid='${a}'; ${insert}; insert into public.mn_budgets values ('${a}','2026-01',100); insert into storage.objects values ('mn-receipts','${a}/${b}.jpg');`
    );
    const chat = `insert into public.mn_chats(owner,id,title,updated,revision,turns,memory) values ('${a}','${b}','private',1,1,'[{}]','{}')`;
    await db.exec(chat);
    await db.exec("update public.mn_chats set revision=2");
    assert.equal((await db.query("select revision from public.mn_chats")).rows[0].revision, 2);
    for (const table of [
      "public.mn_entries",
      "public.mn_budgets",
      "storage.objects",
      "public.mn_chats",
    ])
      assert.equal((await db.query("select * from " + table)).rows.length, 1);
    await db.exec(`set test.uid='${b}'`);
    for (const table of [
      "public.mn_entries",
      "public.mn_budgets",
      "storage.objects",
      "public.mn_chats",
    ]) {
      assert.equal((await db.query("select * from " + table)).rows.length, 0);
      assert.equal((await db.query("delete from " + table + " returning *")).rows.length, 0);
    }
    await assert.rejects(db.exec(insert), /row-level security/);
    await assert.rejects(db.exec(chat), /row-level security/);
    assert.equal(
      (await db.query("update public.mn_chats set revision=3 returning *")).rows.length,
      0
    );
    await assert.rejects(
      db.exec(`insert into storage.objects values ('mn-receipts','${a}/x.jpg')`),
      /row-level security/
    );
    await db.exec("reset role;set role anon");
    await assert.rejects(db.exec("select * from public.mn_entries"), /permission denied/);
    await assert.rejects(db.exec("select * from public.mn_chats"), /permission denied/);
  } finally {
    await db.close();
  }
});
