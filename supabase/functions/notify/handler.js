// Only send encrypted messages to browser push services. Never follow redirects.
export function pushURL(value) {
  const url = new URL(value);
  const host = url.hostname;
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    url.hash ||
    !(
      [
        "fcm.googleapis.com",
        "updates.push.services.mozilla.com",
        "push.services.mozilla.com",
        "web.push.apple.com",
      ].includes(host) ||
      host.endsWith(".notify.windows.com") ||
      host.endsWith(".push.apple.com")
    )
  )
    throw Error("Unsupported push provider");
  return url.href;
}
export function notifier(env, sign, request = fetch) {
  return async (req) => {
    const cron = env("MN_PUSH_CRON");
    if (!cron || cron.length < 32 || req.headers.get("authorization") !== "Bearer " + cron)
      return new Response(null, { status: 401 });
    if (req.method !== "POST") return new Response(null, { status: 405 });
    const service = env("SUPABASE_SERVICE_ROLE_KEY"),
      base = env("SUPABASE_URL");
    const vapidDetails = {
      subject: env("VAPID_SUBJECT"),
      publicKey: env("VAPID_PUBLIC_KEY"),
      privateKey: env("VAPID_PRIVATE_KEY"),
    };
    if (!service || !base || !Object.values(vapidDetails).every(Boolean))
      return new Response(null, { status: 503 });
    async function rpc(name, body = {}) {
      const r = await request(base + "/rest/v1/rpc/" + name, {
        method: "POST",
        headers: {
          apikey: service,
          authorization: "Bearer " + service,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) throw Error("Push storage unavailable");
      return r;
    }
    let queue;
    try {
      queue = await (await rpc("mn_due_push")).json();
    } catch {
      return new Response(null, { status: 503 });
    }
    let sent = 0,
      failed = 0,
      expired = 0;
    async function deliver({ destination, credentials, kind }) {
      try {
        if (!["daily", "budget80", "budget100"].includes(kind)) throw Error("Unknown alert");
        const endpoint = pushURL(destination);
        const { headers, body } = sign({ endpoint, keys: credentials }, JSON.stringify({ kind }), {
          TTL: 3600,
          vapidDetails,
        });
        const response = await request(endpoint, {
          method: "POST",
          headers,
          body,
          redirect: "error",
          signal: AbortSignal.timeout(8000),
        });
        if (response.status === 404 || response.status === 410) {
          await rpc("mn_expire_push", { p_endpoint: destination });
          expired++;
        } else if (response.ok) sent++;
        else failed++;
      } catch {
        failed++;
      }
    }
    for (let i = 0; i < queue.length; i += 10)
      await Promise.all(queue.slice(i, i + 10).map(deliver));
    return Response.json({ sent, expired, failed });
  };
}
