import { openDB } from "idb";

let connection;
function database() {
  return (connection ??= openDB("mn-device-chats", 1, {
    upgrade(db) {
      db.createObjectStore("chats", { keyPath: "id" });
    },
  }));
}
export function chatHeader({ id, title, updated, revision }) {
  return { id, title, updated, revision };
}
function newest(a, b) {
  return b.updated - a.updated;
}
export const deviceChats = {
  async list() {
    const db = await database();
    return (await db.getAll("chats")).map(chatHeader).sort(newest);
  },
  async read(id) {
    const record = await (await database()).get("chats", id);
    if (!record) throw Error("Missing chat");
    return record;
  },
  async write(chat, remove = false) {
    const db = await database();
    const tx = db.transaction("chats", "readwrite");
    const old = await tx.store.get(chat.id);
    if ((old?.revision ?? 0) !== chat.revision) throw Error("Chat changed");
    const record = { ...chat, revision: chat.revision + 1 };
    if (remove) await tx.store.delete(chat.id);
    else await tx.store.put(record);
    await tx.done;
    return record;
  },
  remove(chat) {
    return this.write(chat, true);
  },
};

// All edits and deletions target the exact revision we opened. A second device
// must reload before it can replace a newer conversation.
export function cloudChats(api, owner) {
  const table = () => api.from("mn_chats");
  const own = (q) => q.eq("owner", owner);
  async function data(response) {
    const { data, error } = await response;
    if (error || !data) throw error || Error("Chat unavailable");
    return data;
  }
  const match = (q, chat) => own(q).eq("id", chat.id).eq("revision", chat.revision);
  return {
    async list() {
      const rows = [];
      for (;;) {
        const batch = await data(
          own(table().select("id,title,updated,revision"))
            .order("updated", { ascending: false })
            .order("id")
            .range(rows.length, rows.length + 199)
        );
        rows.push(...batch);
        if (batch.length < 200) return rows;
      }
    },
    read(id) {
      return data(
        own(table().select("id,title,updated,revision,turns,memory")).eq("id", id).single()
      );
    },
    async write(chat) {
      const record = {
        ...chatHeader(chat),
        turns: chat.turns,
        memory: chat.memory,
        revision: chat.revision + 1,
      };
      const q = chat.revision
        ? match(table().update(record), chat)
        : table().insert({ ...record, owner });
      await data(q.select("id").single());
      return record;
    },
    remove(chat) {
      return data(match(table().delete(), chat).select("id").single());
    },
  };
}
