const cachePrefix = "monetary-note-";
const cacheName = cachePrefix + version;
const scope = self.registration.scope;
const indexUrl = new URL("index.html", scope).href;
const assetRoot = new URL("assets/", scope).href;
const assets = new Set(files.map((p) => new URL(p, scope).href));

self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      // Only replace the active shell once the entire new shell can open offline.
      const cache = await caches.open(cacheName);
      const shell = files.filter((p) => !p.startsWith("ocr/") && !p.startsWith("assets/pdf"));
      try {
        await cache.addAll(shell.map((p) => new Request(new URL(p, scope), { cache: "reload" })));
        const index = await cache.match(indexUrl);
        if (!(await index.text()).includes('name="mn-version" content="' + version + '"')) {
          throw new Error("Inconsistent app release");
        }
      } catch (error) {
        await caches.delete(cacheName);
        throw error;
      }
      await self.skipWaiting();
    })()
  )
);

self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      // Keep one previous build for tabs that still need a lazy-loaded chunk.
      const older = (await caches.keys()).filter(
        (name) => name.startsWith(cachePrefix) && name !== cacheName
      );
      await Promise.all(older.slice(0, -1).map((name) => caches.delete(name)));
      await self.clients.claim();
    })()
  )
);

self.addEventListener("message", (event) => {
  if (event.data === "mn:version") event.source?.postMessage({ type: "mn:version", version });
});

self.addEventListener("push", (event) => {
  const messages = {
    daily: "Time to log your spending.",
    budget80: "Your monthly budget is nearing its limit.",
    budget100: "Your monthly budget has reached its limit.",
  };
  let kind;
  try {
    kind = event.data?.json()?.kind;
  } catch {}
  const body = Object.hasOwn(messages, kind)
    ? messages[kind]
    : "Open Monetary Note to review your alerts.";
  event.waitUntil(
    self.registration.showNotification("Monetary Note", {
      body,
      icon: new URL("icon-192.png", self.registration.scope).href,
      tag: "mn-" + kind,
    })
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const scope = self.registration.scope;
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const target = windows.find((w) => w.url.startsWith(scope));
      return target ? target.focus() : self.clients.openWindow(scope);
    })()
  );
});
self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.search || req.headers.has("authorization")) return;
  const key = req.url === scope ? indexUrl : req.url;
  if (!assets.has(key)) {
    if (key.startsWith(assetRoot))
      event.respondWith(
        (async () => {
          const previous = (await caches.keys()).find(
            (name) => name.startsWith(cachePrefix) && name !== cacheName
          );
          const old = previous && (await caches.match(key, { cacheName: previous }));
          return old || fetch(req);
        })()
      );
    return;
  }
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      const match = await cache.match(key);
      if (key === indexUrl && req.mode === "navigate") {
        try {
          const page = await fetch(req, { cache: "no-store" });
          if (
            page.ok &&
            !page.redirected &&
            page.headers.get("content-type")?.includes("text/html")
          )
            return page;
        } catch {}
      }
      if (match) return match;
      const response = await fetch(req);
      if (response.ok && !response.redirected && key !== indexUrl)
        await cache.put(key, response.clone());
      return response;
    })()
  );
});
