"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMe } from "@/lib/me";

interface ClassLite {
  id: string;
  name: string;
  code?: string;
  worldIds: string[];
  memberIds?: string[];
}

export function Classes() {
  const router = useRouter();
  const { me, loaded } = useMe();
  const [data, setData] = useState<{ teaching: ClassLite[]; learning: ClassLite[] } | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!me) return;
    let live = true;
    fetch("/api/classes", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => live && setData(d))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [me]);
  if (!loaded) return null;
  if (!me) {
    return (
      <div className="m-panel-page">
        <h1 className="display m-page-title">Classes</h1>
        <p className="muted">Teachers assign worlds; students predict before they run; the teacher sees every prediction against what the engine computed.</p>
        <Link className="btn primary" href="/signin">Sign in to teach or join a class</Link>
      </div>
    );
  }
  const post = async (url: string, body: unknown) => {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error ?? "Something went wrong.");
    return d;
  };
  return (
    <div className="m-panel-page">
      <h1 className="display m-page-title">Classes</h1>
      <section className="m-signin-grid">
        <form className="m-signin-card" onSubmit={async (e) => { e.preventDefault(); try { const c = await post("/api/classes", { name }); setName(""); router.push(`/class/${c.id}`); } catch (err) { setMsg(String((err as Error).message)); } }}>
          <h2 className="display">Teach</h2>
          <label className="m-context-q">
            <span className="m-context-label">Class name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Class 11 B, Physics" />
          </label>
          <button className="btn primary" type="submit" disabled={name.trim().length < 2}>Create a class</button>
        </form>
        <form className="m-signin-card" onSubmit={async (e) => { e.preventDefault(); try { const c = await post("/api/classes/join", { code }); router.push(`/class/${c.id}`); } catch (err) { setMsg(String((err as Error).message)); } }}>
          <h2 className="display">Join</h2>
          <label className="m-context-q">
            <span className="m-context-label">Code from your teacher</span>
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="K7M2QX" className="num" maxLength={8} />
          </label>
          <button className="btn" type="submit" disabled={code.trim().length < 4}>Join the class</button>
        </form>
      </section>
      {msg ? <p className="m-notice" role="alert">{msg}</p> : null}
      {data?.teaching.length ? (
        <section className="m-shelf">
          <div className="m-section-head"><h2 className="display">You teach</h2></div>
          <ul className="m-index">{data.teaching.map((c) => <li key={c.id}><Link className="m-index-card" href={`/class/${c.id}`}><span className="m-card-title">{c.name}</span><span className="muted m-small">Code {c.code} · {c.memberIds?.length ?? 0} students · {c.worldIds.length} worlds</span></Link></li>)}</ul>
        </section>
      ) : null}
      {data?.learning.length ? (
        <section className="m-shelf">
          <div className="m-section-head"><h2 className="display">You learn in</h2></div>
          <ul className="m-index">{data.learning.map((c) => <li key={c.id}><Link className="m-index-card" href={`/class/${c.id}`}><span className="m-card-title">{c.name}</span><span className="muted m-small">{c.worldIds.length} worlds</span></Link></li>)}</ul>
        </section>
      ) : null}
    </div>
  );
}
