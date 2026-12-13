import React, { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

export function AppUpdate({ pending }) {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    const workers = navigator.serviceWorker;
    const version = document.querySelector('meta[name="mn-version"]')?.content;
    let registration;
    let stopped = false;
    const askVersion = () => workers.controller?.postMessage("mn:version");
    function receive(event) {
      if (event.source === workers.controller && event.data?.type === "mn:version") {
        setAvailable(event.data.version !== version);
      }
    }
    function check() {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      if (registration && !registration.installing) registration.update().catch(() => {});
    }
    workers.addEventListener("message", receive);
    workers.addEventListener("controllerchange", askVersion);
    workers
      .register(import.meta.env.BASE_URL + "sw.js", { updateViaCache: "none" })
      .then((reg) => {
        if (stopped) return;
        registration = reg;
        askVersion();
        check();
      })
      .catch(() => {});
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    return () => {
      stopped = true;
      workers.removeEventListener("message", receive);
      workers.removeEventListener("controllerchange", askVersion);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
    };
  }, []);

  if (!available || pending) return null;
  return (
    <div className="notice" role="status">
      <RefreshCw aria-hidden="true" />
      <span>A new version is ready.</span>
      <button
        className="plain"
        type="button"
        onClick={() => window.location.replace(import.meta.env.BASE_URL)}
      >
        Update now
      </button>
    </div>
  );
}
