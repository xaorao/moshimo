"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { useMe } from "@/lib/me";

export function SignIn() {
  const router = useRouter();
  const { me, refresh } = useMe();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const post = async (url: string, body: unknown) => {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error ?? "Something went wrong.");
    return d;
  };

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const options = await post("/api/auth/register", { step: "options", name });
      const response = await startRegistration({ optionsJSON: options });
      await post("/api/auth/register", { step: "verify", response });
      await refresh();
      router.push("/");
    } catch (e) {
      setError(e instanceof Error && e.name === "NotAllowedError" ? "The passkey prompt was closed. Try again when ready." : e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const login = async () => {
    setBusy(true);
    setError(null);
    try {
      const options = await post("/api/auth/login", { step: "options" });
      const response = await startAuthentication({ optionsJSON: options });
      await post("/api/auth/login", { step: "verify", response });
      await refresh();
      router.push("/");
    } catch (e) {
      setError(e instanceof Error && e.name === "NotAllowedError" ? "The passkey prompt was closed. Try again when ready." : e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (me) {
    return (
      <section className="m-signin">
        <h1 className="display m-page-title">Signed in as {me.name}</h1>
        <button className="btn" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); navigator.serviceWorker?.controller?.postMessage({ type: "clear" }); await refresh(); }}>Sign out</button>
      </section>
    );
  }
  return (
    <section className="m-signin">
      <h1 className="display m-page-title">Sign in</h1>
      <p className="muted">Moshimo uses passkeys: your device’s fingerprint, face or screen lock. No password, no email.</p>
      <div className="m-signin-grid">
        <div className="m-signin-card">
          <h2 className="display">I have been here before</h2>
          <button className="btn primary" onClick={() => void login()} disabled={busy}>Sign in with a passkey</button>
        </div>
        <form className="m-signin-card" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <h2 className="display">I am new</h2>
          <label className="m-context-q">
            <span className="m-context-label">Your name, as others will see it</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="nickname" />
          </label>
          <button className="btn" type="submit" disabled={busy || name.trim().length < 2}>Create a passkey</button>
        </form>
      </div>
      {error ? <p className="m-notice" role="alert">{error}</p> : null}
      <p className="m-small muted">You can use Moshimo without signing in. An account lets you keep worlds across devices, make collections, run classes and leave notes.</p>
    </section>
  );
}
