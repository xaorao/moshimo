"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMe } from "@/lib/me";

interface Data {
  user: { id: string; name: string; createdAt: string };
  self: boolean;
  worlds: { id: string; title: string; mode: string; published: boolean; views: number; remixes: number; prompt: string }[];
  collections: { id: string; title: string; worldIds: string[] }[];
}

export function Profile({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const { id } = use(params);
  const { refresh } = useMe();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const load = async () => {
    const r = await fetch(`/api/users/${id}`, { cache: "no-store" });
    const d = await r.json();
    if (!r.ok) setError(d.error ?? "Not found.");
    else setData(d);
  };
  useEffect(() => {
    let live = true;
    fetch(`/api/users/${id}`, { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, d: await r.json() }))
      .then(({ ok, d }) => {
        if (!live) return;
        if (!ok) setError(d.error ?? "Not found.");
        else setData(d);
      })
      .catch(() => live && setError("Could not load this profile."));
    return () => {
      live = false;
    };
  }, [id]);
  if (error) return <p className="muted">{error}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  return (
    <div className="m-panel-page">
      <h1 className="display m-page-title">{data.user.name}</h1>
      <p className="muted m-small">Making worlds since {new Date(data.user.createdAt).toLocaleDateString()}</p>
      {data.self ? (
        <div className="m-row">
          <Link className="btn small" href="/class">Classes</Link>
          <button className="btn small ghost" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); navigator.serviceWorker?.controller?.postMessage({ type: "clear" }); await refresh(); router.push("/"); }}>Sign out</button>
        </div>
      ) : null}
      <section className="m-shelf">
        <div className="m-section-head"><h2 className="display">{data.self ? "Your worlds" : "Published worlds"}</h2></div>
        {data.worlds.length ? (
          <ul className="m-index">
            {data.worlds.map((w) => (
              <li key={w.id}>
                <Link href={`/w/${w.id}`} className="m-index-card">
                  <span className={`m-mode ${w.mode}`}>{w.mode}</span>
                  <span className="m-card-title">{w.title}</span>
                  <span className="muted m-small">{w.published ? "Published" : "Private link"} · {w.views} {w.views === 1 ? "view" : "views"} · {w.remixes} {w.remixes === 1 ? "remix" : "remixes"}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="muted">No worlds yet.</p>}
      </section>
      <section className="m-shelf">
        <div className="m-section-head"><h2 className="display">Collections</h2></div>
        {data.collections.length ? (
          <ul className="m-index">
            {data.collections.map((c) => (
              <li key={c.id}>
                <Link href={`/c/${c.id}`} className="m-index-card">
                  <span className="m-card-title">{c.title}</span>
                  <span className="muted m-small">{c.worldIds.length} worlds</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="muted">No collections yet.</p>}
        {data.self ? (
          <form className="m-inline-form" onSubmit={async (e) => { e.preventDefault(); const r = await fetch("/api/collections", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title }) }); if (r.ok) { setTitle(""); await load(); } }}>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New collection, e.g. Class 11 mechanics" aria-label="New collection name" />
            <button className="btn small" type="submit" disabled={title.trim().length < 2}>Create</button>
          </form>
        ) : null}
      </section>
    </div>
  );
}
