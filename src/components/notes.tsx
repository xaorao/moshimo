"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { WorldStore } from "@/world/runtime";
import { timeAt } from "@/world/runtime";
import { useMe } from "@/lib/me";

interface Note {
  id: string;
  userName: string;
  progress: number;
  moment: string;
  text: string;
  at: string;
}

function momentLabel(store: WorldStore): string {
  const st = store.getState();
  for (const e of Object.values(st.engines)) {
    if (e.status !== "ready" || e.result.times.length < 2) continue;
    const t = timeAt(e.result, st.progress);
    const u = e.result.timeUnit;
    return u === "s" ? `${t.toFixed(2)} s` : `${u.replace(/s$/, "").toLowerCase()} ${t.toFixed(1)}`;
  }
  return "";
}

export function Notes({ worldId, store }: { worldId: string; store: WorldStore }) {
  const { me } = useMe();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const show = useCallback(
    (list: Note[]) => {
      setNotes(list);
      store.setState({ marks: list.map((n) => ({ progress: n.progress, label: `${n.userName}: ${n.text.slice(0, 60)}` })) });
    },
    [store],
  );
  const load = useCallback(async () => {
    const r = await fetch(`/api/worlds/${worldId}/notes`, { cache: "no-store" });
    const d = (await r.json()) as { notes: Note[] };
    show(d.notes);
  }, [worldId, show]);
  useEffect(() => {
    let live = true;
    fetch(`/api/worlds/${worldId}/notes`, { cache: "no-store" })
      .then((r) => r.json() as Promise<{ notes: Note[] }>)
      .then((d) => live && show(d.notes))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [worldId, show]);
  const post = async () => {
    setError(null);
    const r = await fetch(`/api/worlds/${worldId}/notes`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, progress: store.getState().progress, moment: momentLabel(store) }) });
    const d = await r.json();
    if (!r.ok) setError(d.error);
    else {
      setText("");
      await load();
    }
  };
  const report = async (n: Note) => {
    const reason = prompt("What is wrong with this note?");
    if (!reason) return;
    await fetch("/api/reports", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ targetKind: "note", targetId: n.id, worldId, reason }) });
    setError("Thanks. The note was reported.");
  };
  return (
    <section className="m-notes" aria-label="Notes on this world">
      <span className="label">Notes pinned to moments</span>
      {notes === null ? <p className="m-small muted">Loading…</p> : notes.length ? (
        <ol className="m-notes-list">
          {notes.map((n) => (
            <li key={n.id}>
              <button className="m-note-moment" onClick={() => { store.getState().pause(); store.getState().setProgress(n.progress); }} title="Jump to this moment">{n.moment || `${Math.round(n.progress * 100)}%`}</button>
              <span className="m-note-text"><b>{n.userName}</b> {n.text}</span>
              <button className="btn small ghost" onClick={() => void report(n)} aria-label={`Report note by ${n.userName}`}>Report</button>
            </li>
          ))}
        </ol>
      ) : <p className="m-small muted">No notes yet. Pause at a moment that surprised you and write what you noticed.</p>}
      {me ? (
        <form className="m-row" onSubmit={(e) => { e.preventDefault(); void post(); }}>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={600} placeholder="What did you notice at this moment?" aria-label="Your note" />
          <button className="btn small primary" type="submit" disabled={text.trim().length < 2}>Pin note here</button>
        </form>
      ) : <p className="m-small"><Link href="/signin">Sign in</Link> to pin a note.</p>}
      {error ? <p className="m-notice">{error}</p> : null}
    </section>
  );
}
