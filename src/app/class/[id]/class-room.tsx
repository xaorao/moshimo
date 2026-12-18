"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";

interface Pred {
  id: string;
  userName: string;
  worldId: string;
  question: string;
  guess: number;
  actual: number | null;
  correct: boolean | null;
  status?: "checked" | "world-changed" | "branched";
  at: string;
}

interface Data {
  id: string;
  name: string;
  code?: string;
  teacher: boolean;
  worlds: { id: string; title: string; href: string }[];
  members: { id: string; name: string }[];
  predictions: Pred[];
}

export function ClassRoom({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const load = async () => {
    const r = await fetch(`/api/classes/${id}`, { cache: "no-store" });
    const d = await r.json();
    if (!r.ok) setError(d.error ?? "Not found.");
    else setData(d);
  };
  useEffect(() => {
    let live = true;
    const pull = () =>
      fetch(`/api/classes/${id}`, { cache: "no-store" })
        .then(async (r) => ({ ok: r.ok, d: await r.json() }))
        .then(({ ok, d }) => {
          if (!live) return;
          if (!ok) setError(d.error ?? "Not found.");
          else setData(d);
        })
        .catch(() => undefined);
    void pull();
    const h = setInterval(pull, 15000);
    return () => {
      live = false;
      clearInterval(h);
    };
  }, [id]);
  if (error) return <p className="muted">{error} <Link href="/class">Classes</Link></p>;
  if (!data) return <p className="muted">Loading…</p>;
  const byWorld = new Map<string, Pred[]>();
  for (const p of data.predictions) byWorld.set(p.worldId, [...(byWorld.get(p.worldId) ?? []), p]);
  return (
    <div className="m-panel-page">
      <h1 className="display m-page-title">{data.name}</h1>
      {data.teacher ? (
        <p>Students join at <b>/class</b> with the code <span className="m-code">{data.code}</span> · {data.members.length} joined{data.members.length ? `: ${data.members.map((m) => m.name).join(", ")}` : ""}</p>
      ) : null}
      <section className="m-shelf">
        <div className="m-section-head"><h2 className="display">Worlds</h2></div>
        {data.worlds.length ? (
          <ul className="m-index">
            {data.worlds.map((w) => {
              const ps = byWorld.get(w.id) ?? [];
              const right = ps.filter((p) => p.correct).length;
              return (
                <li key={w.id}>
                  <Link className="m-index-card" href={w.href}>
                    <span className="m-card-title">{w.title}</span>
                    <span className="muted m-small">{data.teacher ? `${ps.length} predictions · ${ps.length ? Math.round((right / ps.length) * 100) : 0}% close` : "Open it, predict, then run"}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : <p className="muted">{data.teacher ? "No worlds yet. Paste a world link below." : "Your teacher has not added worlds yet."}</p>}
        {data.teacher ? (
          <form className="m-inline-form" onSubmit={async (e) => { e.preventDefault(); const r = await fetch(`/api/classes/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ addWorld: link }) }); const d = await r.json(); if (!r.ok) setMsg(d.error); else { setLink(""); setMsg(null); await load(); } }}>
            <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste a world link, e.g. /f/projectile" aria-label="World link" />
            <button className="btn small" type="submit" disabled={!link.trim()}>Add world</button>
          </form>
        ) : null}
        {msg ? <p className="m-notice">{msg}</p> : null}
      </section>
      <section className="m-shelf">
        <div className="m-section-head"><h2 className="display">{data.teacher ? "Predictions" : "Your predictions"}</h2></div>
        {data.predictions.length ? (
          <table className="m-table">
            <thead>
              <tr>{data.teacher ? <th>Student</th> : null}<th>Question</th><th>Guess</th><th>Engine</th><th>Result</th></tr>
            </thead>
            <tbody>
              {[...data.predictions].sort((a, b) => b.at.localeCompare(a.at)).map((p) => (
                <tr key={p.id}>
                  {data.teacher ? <td>{p.userName}</td> : null}
                  <td>{p.question}</td>
                  <td className="num">{p.guess}</td>
                  <td className="num">{p.actual === null ? "—" : Math.round(p.actual * 100) / 100}</td>
                  <td>{p.correct === null ? (p.status === "world-changed" ? "Not checked: the world was edited" : p.status === "branched" ? "Not checked: a branch was used" : "—") : p.correct ? "Close" : "Off"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="muted">No predictions yet.</p>}
      </section>
    </div>
  );
}
