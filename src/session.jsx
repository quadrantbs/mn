import { detachPush } from "./notifications";
import React, { useEffect, useState } from "react";
import * as local from "./storage";
import { available, cloudLedger, connect } from "./cloud";
import { Dialog } from "./dialogs";

export function Session({ App }) {
  const [account, setAccount] = useState(null);
  const [ready, setReady] = useState(!available);
  const [warning, setWarning] = useState("");
  useEffect(() => {
    if (!available) return;
    const callback = new URL(location.href);
    if (
      callback.searchParams.has("error") ||
      new URLSearchParams(callback.hash.slice(1)).has("error")
    ) {
      setWarning(
        "Google sign-in was not completed. Check that this account has access. Your device ledger is still available."
      );
      history.replaceState(null, "", location.pathname);
    }
    let active = true,
      subscription;
    connect()
      .then((client) => {
        if (!active) return;
        subscription = client.auth.onAuthStateChange((event, session) => {
          if (!active) return;
          const user = session?.user;
          setAccount((previous) =>
            !user
              ? null
              : previous?.id === user.id
                ? previous
                : {
                    id: user.id,
                    email: user.email,
                    store: cloudLedger(client, user.id),
                  }
          );
          setReady(true);
        }).data.subscription;
      })
      .catch(() => {
        setWarning("Cloud configuration unavailable. Using this device only.");
        setReady(true);
      });
    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, []);
  useEffect(() => {
    const notify = () =>
      setWarning(
        "Transaction saved, but an old receipt may remain in private storage. Review storage before relying on deletion."
      );
    window.addEventListener("mn:cleanup-failed", notify);
    return () => window.removeEventListener("mn:cleanup-failed", notify);
  }, []);
  if (!ready) return <p className="shell">Opening your ledger…</p>;
  return (
    <>
      {warning && (
        <p role="alert" className="shell">
          {warning}
        </p>
      )}
      <App key={account?.id || "local"} store={account?.store || local} account={account} />
    </>
  );
}

export function Account({ close, account }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function auth() {
    setBusy(true);
    try {
      const { auth } = await connect();
      if (account) await detachPush(account);
      const { error } = account
        ? await auth.signOut({ scope: "local" })
        : await auth.signInWithOAuth({
            provider: "google",
            options: {
              queryParams: { prompt: "select_account" },
              redirectTo: location.origin + import.meta.env.BASE_URL,
            },
          });
      if (error) throw error;
      if (account) close();
    } catch {
      setBusy(false);
      setError("Could not change accounts. Check the connection and try again.");
    }
  }
  return (
    <Dialog title={account ? "Cloud ledger" : "Device ledger"} close={close} busy={busy}>
      <div className="panel-body">
        {account ? (
          <>
            <strong>{account.email}</strong>
            <p>
              Changes are saved to your private online ledger. Return to this tab or refresh to see
              changes from another device.
            </p>
            <p>Signing out returns you to the separate device ledger.</p>
          </>
        ) : (
          <>
            <p>
              This device ledger is shared by anyone using this browser profile. Signing in opens a
              separate cloud ledger and never copies local entries automatically.
            </p>
            {!available && (
              <p className="tip">
                Google sign-in and Gemini are not configured for this installation. The on-device
                assistant and bank import are available.
              </p>
            )}
          </>
        )}
        {available && (
          <button className="primary" disabled={busy} onClick={auth}>
            {account ? "Sign out" : "Sign in with Google"}
          </button>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </Dialog>
  );
}
