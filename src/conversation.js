import { runAgent } from "./agent.js";
import { localIntent, resolveIntent } from "./assistant.js";
import { shift, rupiah, summarize } from "./ledger.js";
import { generalPayload } from "../supabase/functions/_shared/general.js";

const money =
  /\b(anggaran|budget|saldo|pengeluaran|pemasukan|transaksi|tabung|menabung|nabung|beli|gaji|bayar|belanja|habis|makan|spent|earned|income|salary|expense|expenses|spending|balance|bought|paid|ledger|catat|rekap|ringkas|summary|add|dapat|terima|saving|savings|save|uang|keuangan)\b/i;
const lastMonth = /bulan lalu|last month/i;
const find =
  /^(?:cari(?:kan)?|temukan|search|find|tampilkan|lihat)\s+(?:(?:transaksi|entries|transactions?)\s+)?(.+)/i;
export function isLedgerMessage(text) {
  if (
    /\b(ingatkan|ingetin|remind|anggaranku|pengeluaranku|pemasukanku|saldoku|transaksiku|gajiku|uangku|tabunganku)\b/i.test(
      text
    )
  )
    return true;
  if (
    find.test(text) &&
    !/^(?:cari|carikan|find|search) (?:ide|informasi|ideas?|inspiration|a recipe|resep|tahu)\b/i.test(
      text
    )
  )
    return true;
  if (
    /\b(?:tips|apa itu|what is|how to|jelaskan|resep|rekomendasi|ide)\b/i.test(text) &&
    !/\b(?:aku|saya|my|catat|rekap)\b/i.test(text)
  )
    return false;
  return money.test(text) || /\b(?:rp\.?\s*\d|[0-9]+\s*(?:rb|jt|ribu|juta))\b/i.test(text);
}
function planReminder(message) {
  const monthly = message.match(
    /(?:setiap\s+(?:tgl\.?|tanggal)|monthly on|every month on)\s*(\d{1,2})\b/i
  );
  const at = message.match(
    /\b(?:jam|pukul|at)\s*(\d{1,2})(?:[.:](\d{2}))?\s*(malam|sore|pm|am|pagi)?/i
  );
  let hour = Number(at?.[1] ?? 20);
  const minute = Number(at?.[2] ?? 0);
  if (/malam|sore|pm/i.test(at?.[3] || "") && hour < 12) hour += 12;
  if (/am|pagi/i.test(at?.[3] || "") && hour === 12) hour = 0;
  if (hour >= 24 || minute >= 60 || (monthly && (+monthly[1] < 1 || +monthly[1] > 31)))
    return { text: "Check the day and time before setting a reminder." };
  const time = [hour, minute].map((n) => String(n).padStart(2, "0")).join(":");
  if (monthly) {
    const label = message
      .split(monthly[0])[0]
      .replace(/^.*?(?:ingatkan|ingetin|remind)(?:\s+(?:aku|saya|me))?\s*/i, "")
      .replace(at?.[0] || "", "")
      .trim();
    return {
      text: "Review monthly reminder · day " + Number(monthly[1]) + " at " + time,
      reminder: {
        monthly: true,
        day: Number(monthly[1]),
        label: label.slice(0, 100) || "Monthly reminder",
        monthlyTime: time,
      },
    };
  }
  if (/setiap hari|tiap hari|daily|every day/i.test(message) && at)
    return { text: "Review daily check-in · " + time, reminder: { daily: true, time } };
  return {
    text: "Coba “Ingatkan aku bayar listrik setiap tanggal 20 jam 19.00” atau “Ingatkan aku catat pengeluaran tiap hari jam 8 malam”.",
  };
}

export async function privateTurn(options, previous) {
  const { message, selected, date, rows, budgets, signal, trace } = options;
  signal.throwIfAborted();
  if (/\b(ingatkan|ingetin|remind)\b/i.test(message)) {
    trace("Prepare reminder");
    return planReminder(message);
  }
  if (
    /^(?:halo|hai|hi|hey|hello|apa kabar|pagi|malam)\b[!,.\s?]*(?:apa kabar|gimana kabarmu)?[?!.\s]*$/i.test(
      message
    )
  ) {
    return {
      text: "Halo! Aku siap bantu cek catatanmu.",
      general: true,
    };
  }
  const follow =
    previous &&
    !/\b(ingatkan|ingetin|remind|beli|bayar|catat|add|bought|spent|paid|jangan|hapus|delete)\b/i.test(
      previous
    ) &&
    localIntent(previous, date).action !== "draft" &&
    /^(?:kalau |kalo |dan |what about |how about )?(?:bulan lalu|last month|bulan ini|this month|hari ini|today)[?.! ]*$/i.test(
      message
    );
  const question = follow ? previous + " " + message : message;
  const period = lastMonth.test(message)
    ? shift(selected, -1)
    : /hari ini|today/i.test(message)
      ? date
      : message.match(/\b\d{4}-(?:0[1-9]|1[0-2])\b/)?.[0] || selected;
  const lookup = (follow ? previous : message).match(find);
  if (lookup) {
    const filter = lookup[1]
      .replace(/(?:bulan lalu|bulan ini|hari ini|last month|this month|today|\d{4}-\d\d|[?])/gi, "")
      .trim()
      .replace(/^["']|["']$/g, "")
      .toLowerCase();
    if (!filter) return { text: "Masukkan kata yang mau dicari, misalnya “Cari kopi”." };
    trace("Find transactions · " + period);
    const found = rows.filter(
      (r) => r.date.startsWith(period) && (r.desc + " " + r.category).toLowerCase().includes(filter)
    );
    const total = summarize(found, period);
    trace("Summarize matches");
    return {
      text: [
        period + " · " + found.length + " matches",
        "Income " + rupiah(total.income) + " · Expenses " + rupiah(total.expense),
        ...found.slice(0, 8).map((r) => r.date + " · " + r.desc + " · " + rupiah(r.amount)),
      ].join("\n"),
    };
  }
  if (!money.test(question) && localIntent(question, date).action !== "draft")
    return {
      text: "Pesan ini tetap privat. Coba “Cari kopi” atau “Rekap bulan ini”.",
      general: true,
    };
  if (/\b(nabung|menabung|tabung|saving|savings|save money)\b/i.test(question)) {
    const month = period.slice(0, 7);
    trace("Summarize · " + month);
    const stats = summarize(rows, month);
    if (!stats.income)
      return {
        text:
          "Belum ada pemasukan tercatat untuk " +
          month +
          ". Catat pemasukan dulu agar sisa dana bisa dihitung.",
      };
    const biggest = stats.groups[0];
    trace("Check budget and top category");
    const left = budgets[month] ? budgets[month] - stats.expense : null;
    return {
      text: [
        month + " · Sisa dari transaksi tercatat " + rupiah(stats.balance),
        left !== null ? "Sisa anggaran " + rupiah(left) : "",
        biggest
          ? "Pengeluaran terbesar di " +
            biggest[0] +
            " (" +
            rupiah(biggest[1]) +
            "). Jika dikurangi 10%, selisihnya " +
            rupiah(Math.round(biggest[1] * 0.1)) +
            "."
          : "",
        "Berapa target tabunganmu dan kapan ingin dicapai?",
      ]
        .filter(Boolean)
        .join("\n"),
    };
  }
  const parts = message.split(/\s+(?:sama|dan|and)\s+/i);
  if (
    parts.length > 1 &&
    parts.length <= 6 &&
    /\b(beli|bayar|bought|spent)\b/i.test(parts[0]) &&
    !/[?]|\b(jangan|batal|cancel|don't|do not|kalau|misalnya|if)\b/i.test(message)
  ) {
    const drafts = parts.map((s, i) => {
      const intent = localIntent(
        i && !/\b(beli|bayar|bought|spent|terima|gaji|dapat|income)\b/i.test(s) ? "beli " + s : s,
        date
      );
      return intent.action === "draft" && resolveIntent(intent, rows, selected, date).draft;
    });
    if (drafts.every(Boolean)) {
      trace("Prepare " + drafts.length + " drafts");
      return { text: "Check each expense before saving.", drafts };
    }
    return {
      text: "Tulis nominal terpisah untuk setiap transaksi, misalnya “Beli kopi 25 ribu dan bensin 50 ribu”.",
    };
  }
  if (/\b(jangan|batal|cancel|do not|don't|hapus|delete)\b/i.test(message))
    return { text: "Tidak ada catatan yang diubah." };
  const normalized = follow
    ? previous.replace(
        /bulan lalu|bulan ini|hari ini|last month|this month|today|\d{4}-\d\d/gi,
        ""
      ) +
      " " +
      message
    : message;
  return runAgent({
    ...options,
    message: normalized,
    selected: /anggaran|budget|kenapa|why|banding|compare/i.test(normalized)
      ? period.slice(0, 7)
      : selected,
  });
}

// The simulation never invokes a network client. Only approved general turns
// can become context, even when a user switches modes in the same dialog.
export async function generalTurn({ message, consent, context, history, send, signal }) {
  if (consent !== true) throw Error("consent");
  const payload = generalPayload(message, context === true ? history : []);
  signal.throwIfAborted();
  if (send) return send(payload, signal);
  const greeting = /^(?:halo|hai|hi|hey|hello|apa kabar)\b/i.test(message);
  const reply = greeting
    ? "Halo! Kabar baik. Mau ngobrol tentang apa hari ini?"
    : payload.history.length
      ? "Contoh balasan lanjutan. Konteks percakapan umum disertakan dalam simulasi ini."
      : "Pesan lolos pemeriksaan lokal. Ini simulasi, jadi belum ada jawaban dari Gemini.";
  return { text: reply, steps: [], simulated: true };
}
