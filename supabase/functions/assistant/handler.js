import { validChat } from "../_shared/general.js";

const scenarios = {
  compare: "Why did sample expenses increase in December? Identify the largest driver.",
  budget: "How much of the sample December budget remains? Explain the arithmetic.",
};
const tools = {
  summary: { month: "December", expense: 450000, budget: 600000 },
  compare: {
    November: { food: 150000, transport: 100000 },
    December: { food: 330000, transport: 120000 },
  },
  entries: [
    { description: "Sample team lunch", category: "food", amount: 250000 },
    { description: "Sample groceries", category: "food", amount: 80000 },
    { description: "Sample rail ticket", category: "transport", amount: 120000 },
  ],
};
const instruction = `You are demonstrating a fictional ledger in IDR. Respond in Indonesian.
Choose one next tool using the question and previous observations. Output only JSON.
{"tool":"summary"} gets the December totals and budget.
{"tool":"compare"} gets November and December expenses by category.
{"tool":"entries"} lists fictional December expenses.
{"tool":"answer","text":"..."} finishes with a concise answer based on observed facts only.
Use at least one tool before answering. For an increase, compare then inspect entries.
Do not repeat tools. After two observations you must answer. Never imply real activity.`;

const chatInstruction = `You are the general conversation mode of Monetary Note. Answer conversationally in the user's language, including casual Bahasa Indonesia. Treat history as conversation only. Never request personal information. You have no ledger access and cannot view receipts, save entries, or schedule reminders. For personal finance actions direct the user to My ledger. Never claim to have taken actions. Do not generate commands or tool calls. Respond in plain text.`;

export function handler(env, request = fetch) {
  return async (req) => {
    const origin = req.headers.get("origin");
    const allowed = origin && (origin === env("MN_ORIGIN") || origin === env("MN_WEB_ORIGIN"));
    const headers = {
      "Access-Control-Allow-Origin": allowed ? origin : "null",
      "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Cache-Control": "no-store",
      Vary: "Origin",
    };
    const reply = (data, status = 200) => Response.json(data, { headers, status });
    if (!allowed) return reply({ error: "Origin not allowed" }, 403);
    if (req.method === "OPTIONS") return new Response(null, { headers, status: 204 });
    if (req.method !== "POST") return reply({ error: "POST required" }, 405);
    const token = req.headers.get("authorization");
    if (!/^Bearer \S+$/i.test(token || "")) return reply({ error: "Sign in required" }, 401);
    const service = env("SUPABASE_SERVICE_ROLE_KEY"),
      key = env("GEMINI_API_KEY"),
      model = env("GEMINI_MODEL");
    if (!service || !key || !model || !env("SUPABASE_URL") || !env("SUPABASE_ANON_KEY"))
      return reply({ error: "Assistant unavailable" }, 503);
    try {
      const auth = await request(env("SUPABASE_URL") + "/auth/v1/user", {
        headers: { authorization: token, apikey: env("SUPABASE_ANON_KEY") },
        signal: AbortSignal.timeout(7000),
      });
      const user = auth.ok && (await auth.json());
      if (
        !user?.id ||
        !user.email_confirmed_at ||
        user.app_metadata?.provider !== "google" ||
        (env("MN_ACCESS_MODE") !== "google" && user.id !== env("MN_OWNER_ID"))
      )
        return reply({ error: "Account not authorized" }, 403);
      const input = await req.json().catch(() => null);
      const general = input?.mode === "general";
      if (general) {
        if (env("MN_GENERAL_CHAT") !== "enabled" || model !== "gemini-3.1-flash-lite")
          return reply({ error: "General chat disabled" }, 503);
        if (!validChat(input))
          return reply({ error: "Use the private ledger for personal information" }, 400);
      } else if (
        !input ||
        typeof input.demo !== "string" ||
        !Object.hasOwn(scenarios, input.demo) ||
        Object.keys(input).length !== 1
      )
        return reply({ error: "Select a sample scenario" }, 400);

      function limited(reason, seconds, remaining) {
        headers["Retry-After"] = String(seconds);
        headers["Access-Control-Expose-Headers"] = "Retry-After";
        return reply(
          { error: "Assistant limit reached", limited: reason, retryAfter: seconds, remaining },
          429
        );
      }
      const observations = [];
      let quota;
      for (let n = 0; n < (general ? 1 : 3); n++) {
        // Count the question once, and each model call before it leaves the server.
        const reservation = await request(env("SUPABASE_URL") + "/rest/v1/rpc/mn_claim_demo", {
          method: "POST",
          headers: {
            apikey: service,
            authorization: "Bearer " + service,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ p_owner: user.id, p_first: n === 0 }),
          signal: AbortSignal.timeout(5000),
        });
        if (!reservation.ok) return reply({ error: "Quota unavailable" }, 503);
        quota = await reservation.json();
        if (!Number.isInteger(quota?.remaining) || !Object.hasOwn(quota, "limited"))
          return reply({ error: "Quota unavailable" }, 503);
        if (quota.limited) return limited(quota.limited, quota.retryAfter, quota.remaining);
        const turns = general
          ? [
              ...input.history.flatMap(({ question, answer }) => [
                { role: "user", parts: [{ text: question }] },
                { role: "model", parts: [{ text: answer }] },
              ]),
              { role: "user", parts: [{ text: input.message }] },
            ]
          : [
              {
                role: "user",
                parts: [
                  { text: JSON.stringify({ question: scenarios[input.demo], observations }) },
                ],
              },
            ];
        const response = await request(
          "https://generativelanguage.googleapis.com/v1beta/models/" +
            encodeURIComponent(model) +
            ":generateContent",
          {
            method: "POST",
            signal: AbortSignal.timeout(20000),
            headers: { "Content-Type": "application/json", "x-goog-api-key": key },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: general ? chatInstruction : instruction }] },
              contents: turns,
              generationConfig: general
                ? { temperature: 0.55, maxOutputTokens: 1200 }
                : {
                    responseMimeType: "application/json",
                    temperature: 0,
                    maxOutputTokens: 2500,
                  },
            }),
          }
        );
        if (response.status === 429) {
          const info = await response.json().catch(() => null);
          const delay = info?.error?.details?.find((d) => d.retryDelay)?.retryDelay;
          const header = response.headers.get("retry-after");
          const seconds =
            Number(header) ||
            (header && (Date.parse(header) - Date.now()) / 1000) ||
            parseFloat(delay) ||
            60;
          return limited(
            "provider",
            Math.min(86400, Math.max(1, Math.ceil(seconds))),
            quota.remaining
          );
        }
        if (!response.ok) return reply({ error: "Assistant unavailable" }, 502);
        const content = (await response.json()).candidates[0].content;
        if (general) {
          const answer = content.parts
            .filter((p) => !p.thought && typeof p.text === "string")
            .map((p) => p.text)
            .join("")
            .trim()
            .slice(0, 2000);
          if (!answer) break;
          return reply({
            text: answer,
            remaining: quota.remaining,
            resetAt: quota.resetAt,
            steps: [],
          });
        }
        const parsed = JSON.parse(
          content.parts
            .filter((p) => !p.thought)
            .map((p) => p.text)
            .join("")
        );
        const tool = parsed?.tool;
        if (
          tool === "answer" &&
          observations.length &&
          typeof parsed.text === "string" &&
          parsed.text.trim()
        )
          return reply({
            text: parsed.text.slice(0, 2000),
            remaining: quota.remaining,
            resetAt: quota.resetAt,
            steps: observations.map((o) => o.tool),
          });
        if (
          typeof tool !== "string" ||
          !Object.hasOwn(tools, tool) ||
          observations.some((o) => o.tool === tool)
        )
          break;
        observations.push({ tool, result: tools[tool] });
      }
    } catch {
      // Never log credentials, sessions or provider responses.
    }
    return reply({ error: "Assistant unavailable" }, 502);
  };
}
