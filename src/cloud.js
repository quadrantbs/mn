import { validChat } from "../supabase/functions/_shared/general.js";
import { cloudChats } from "./chatStore.js";
const bucket = "mn-receipts";
const config = import.meta.env || {};
export const available = Boolean(config.VITE_SUPABASE_URL && config.VITE_SUPABASE_PUBLISHABLE_KEY);
let client;
export function connect() {
  if (!available) throw Error("No personal project configured");
  return (client ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(config.VITE_SUPABASE_URL, config.VITE_SUPABASE_PUBLISHABLE_KEY, {
      auth: { flowType: "pkce", storageKey: "mn:auth", persistSession: true },
    })
  ));
}

function unwrap({ data, error }) {
  if (error) throw error;
  return data;
}
function encode(r, owner, path = null) {
  return {
    owner,
    id: r.id,
    day: r.date,
    kind: r.type,
    amount: r.amount,
    category: r.category,
    description: r.desc,
    created: r.created,
    photo_path: path,
  };
}
function decode(r) {
  return {
    id: r.id,
    date: r.day,
    type: r.kind,
    amount: Number(r.amount),
    category: r.category,
    desc: r.description,
    created: Number(r.created),
    photo: !!r.photo_path,
    path: r.photo_path,
    revision: r.revision,
  };
}

export function cloudLedger(api, owner) {
  async function invokeAssistant(body, signal) {
    const result = await api.functions.invoke("assistant", { body, signal });
    const response = result.error?.context;
    if (response?.status === 429) {
      const details = await response.json().catch(() => ({}));
      return {
        limited: details.limited || "provider",
        remaining: details.remaining,
        retryAfter: Number(details.retryAfter) || 60,
      };
    }
    return unwrap(result);
  }
  const receipts = api.storage.from(bucket);
  const entries = () => api.from("mn_entries");
  const limits = () => api.from("mn_budgets");
  const scope = (op, r) => op.eq("owner", owner).eq("id", r.id).eq("revision", r.revision);
  async function cleanup(path) {
    if (!path) return;
    try {
      unwrap(await receipts.remove([path]));
    } catch {
      window.dispatchEvent(new Event("mn:cleanup-failed"));
    }
  }
  return {
    cloud: true,
    chats: cloudChats(api, owner),
    async load() {
      const rows = [];
      for (;;) {
        const offset = rows.length;
        const part = unwrap(
          await entries()
            .select()
            .eq("owner", owner)
            .order("day", { ascending: false })
            .order("created", { ascending: false })
            .order("id")
            .range(offset, offset + 499)
        );
        rows.push(...part.map(decode));
        if (part.length < 500) break;
      }
      const budgets = unwrap(await limits().select().eq("owner", owner));
      return { rows, budgets: Object.fromEntries(budgets.map((b) => [b.month, Number(b.amount)])) };
    },
    async getPhoto(row) {
      return unwrap(await receipts.download(row.path));
    },
    async saveRow(row, photo, previous) {
      const path = photo ? owner + "/" + crypto.randomUUID() + ".jpg" : null;
      if (photo)
        unwrap(await receipts.upload(path, photo, { contentType: "image/jpeg", upsert: false }));
      const record = encode(row, owner, path);
      const action = previous
        ? scope(entries().update({ ...record, revision: crypto.randomUUID() }), previous)
        : entries().insert(record);
      const result = await action.select("id").single();
      // Don't delete a new image if an interrupted response leaves commit status unknown.
      if (result.error && result.status >= 400 && result.status < 500) await cleanup(path);
      unwrap(result);
      await cleanup(previous?.path);
    },
    async removeRow(row) {
      unwrap(await scope(entries().delete(), row).select("id").single());
      await cleanup(row.path);
    },
    async saveBudget(month, amount) {
      unwrap(
        await (amount
          ? limits().upsert({ owner, month, amount }, { onConflict: "owner,month" })
          : limits().delete().eq("owner", owner).eq("month", month))
      );
    },
    async addBatch(rows) {
      unwrap(await entries().insert(rows.map((r) => encode(r, owner))));
    },
    async setPush(endpoint, keys, prefs) {
      unwrap(
        await api.rpc("mn_set_push", {
          p_endpoint: endpoint,
          p_keys: keys,
          p_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          p_reminder: prefs.daily ? prefs.time : null,
          p_budget: prefs.budget,
        })
      );
    },
    async runDemo(demo, signal) {
      if (demo !== "compare" && demo !== "budget") throw Error("Unknown demo");
      return invokeAssistant({ demo }, signal);
    },
    async chat(body, signal) {
      if (!validChat(body)) throw Error("private");
      return invokeAssistant(body, signal);
    },
  };
}
