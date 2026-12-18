"use client";

import { aiHeaders } from "@/lib/ai-settings";

import { useEffect, useMemo, useState } from "react";
import { controlLabels } from "./butterfly";

export interface Role {
  name: string;
  goal: string;
  controls: string[];
  watches: string[];
  voice: string;
}

function cssEscape(s: string): string {
  return s.replace(/["\\]/g, "\\$&");
}

export function Roles({ program, snapshot }: { program: string; snapshot: () => string }) {
  const [found, setFound] = useState<{ program: string; roles: Role[] | null; error: string | null } | null>(null);
  const roles = found?.program === program ? found.roles : null;
  const error = found?.program === program ? found.error : null;
  const [active, setActive] = useState<number | null>(null);
  const [question, setQuestion] = useState("");
  const [chat, setChat] = useState<{ who: "you" | "them"; text: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const labels = useMemo(() => controlLabels(program), [program]);

  useEffect(() => {
    let live = true;
    fetch("/api/roles", { method: "POST", headers: { "content-type": "application/json", ...aiHeaders() }, body: JSON.stringify({ program }) })
      .then(async (r) => {
        const d = (await r.json()) as { roles?: Role[]; error?: string };
        if (!live) return;
        if (!r.ok || !d.roles) setFound({ program, roles: null, error: d.error ?? "Could not find roles." });
        else setFound({ program, roles: d.roles, error: null });
      })
      .catch(() => live && setFound({ program, roles: null, error: "Could not reach the server. Check your connection and try again." }));
    return () => {
      live = false;
    };
  }, [program]);

  const role = active !== null && roles ? roles[active] : null;
  const css = useMemo(() => {
    if (!role) return "";
    const owned = role.controls.map((v) => labels[v]).filter(Boolean);
    const notOwned = owned.map((l) => `:not([data-control="${cssEscape(l)}"])`).join("");
    const watched = role.watches.map((r) => `.m-world .m-readout[data-ref="${cssEscape(r)}"]`).join(",");
    return `.m-world-cell:first-child [data-control]${notOwned}{opacity:.32;pointer-events:none;filter:grayscale(1)}${watched ? `${watched}{outline:2px solid var(--vermilion);outline-offset:6px}` : ""}`;
  }, [role, labels]);

  const ask = async () => {
    if (!role || !question.trim()) return;
    const q = question.trim();
    setQuestion("");
    setChat((c) => [...c, { who: "you", text: q }]);
    setBusy(true);
    try {
      const r = await fetch("/api/ask-role", { method: "POST", headers: { "content-type": "application/json", ...aiHeaders() }, body: JSON.stringify({ program, role, snapshot: snapshot(), question: q, history: chat }) });
      const d = (await r.json()) as { answer?: string; error?: string };
      setChat((c) => [...c, { who: "them", text: d.answer ?? d.error ?? "No answer." }]);
    } catch {
      setChat((c) => [...c, { who: "them", text: "Could not reach the server. Check your connection and ask again." }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="m-roles" aria-label="Become anyone">
      {css ? <style>{css}</style> : null}
      {!roles && !error ? <p className="m-small muted">Finding who matters in this world…</p> : null}
      {error ? <p className="m-notice">{error}</p> : null}
      {roles ? (
        <div className="m-roles-row" role="tablist" aria-label="Roles">
          <button role="tab" aria-selected={active === null} className={`m-chip${active === null ? " on" : ""}`} onClick={() => { setActive(null); setChat([]); }}>Everyone</button>
          {roles.map((r, i) => (
            <button key={r.name} role="tab" aria-selected={active === i} className={`m-chip${active === i ? " on" : ""}`} onClick={() => { setActive(i); setChat([]); }}>{r.name}</button>
          ))}
        </div>
      ) : null}
      {role ? (
        <div className="m-role-body">
          <p className="m-role-goal"><span className="label">{role.name} wants</span> {role.goal}</p>
          <p className="m-small muted">
            {role.controls.length ? <>You now decide only: {role.controls.map((v) => labels[v] ?? v).join(", ")}. </> : <>This role decides none of the settings; watch how others’ choices land on them. </>}
            {role.watches.length ? "Outlined numbers are the ones they watch." : null}
          </p>
          <div className="m-role-chat" aria-live="polite">
            {chat.map((m, i) => (
              <p key={i} className={`m-role-msg ${m.who}`}>{m.text}</p>
            ))}
            {busy ? <p className="m-role-msg them muted">…</p> : null}
          </div>
          <form className="m-row" onSubmit={(e) => { e.preventDefault(); void ask(); }}>
            <input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={`Ask ${role.name} why…`} aria-label={`Ask ${role.name}`} />
            <button className="btn small primary" type="submit" disabled={busy || !question.trim()}>Ask</button>
          </form>
        </div>
      ) : null}
    </section>
  );
}
