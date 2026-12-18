"use client";

import { useEffect, useState } from "react";

interface Report {
  id: string;
  targetKind: string;
  targetId: string;
  worldId: string;
  reason: string;
  at: string;
  status: string;
}

export function AdminReports() {
  const [reports, setReports] = useState<Report[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = async () => {
    const r = await fetch("/api/admin/reports", { cache: "no-store" });
    const d = await r.json();
    if (!r.ok) setError(d.error);
    else setReports(d.reports);
  };
  useEffect(() => {
    let live = true;
    fetch("/api/admin/reports", { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, d: await r.json() }))
      .then(({ ok, d }) => {
        if (!live) return;
        if (!ok) setError(d.error);
        else setReports(d.reports);
      })
      .catch(() => live && setError("Could not load reports."));
    return () => {
      live = false;
    };
  }, []);
  const act = async (id: string, action: "hide" | "keep") => {
    await fetch("/api/admin/reports", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, action }) });
    await load();
  };
  if (error) return <p className="muted">{error}</p>;
  if (!reports) return <p className="muted">Loading…</p>;
  return (
    <div className="m-panel-page">
      <h1 className="display m-page-title">Reports</h1>
      {reports.length ? (
        <table className="m-table">
          <thead><tr><th>When</th><th>What</th><th>Reason</th><th>Status</th><th /></tr></thead>
          <tbody>
            {reports.map((r) => (
              <tr key={r.id}>
                <td>{new Date(r.at).toLocaleString()}</td>
                <td><a href={`/w/${r.worldId}`}>{r.targetKind} {r.targetId}</a></td>
                <td>{r.reason}</td>
                <td>{r.status}</td>
                <td className="m-row">{r.status === "open" ? <><button className="btn small" onClick={() => void act(r.id, "hide")}>Hide</button><button className="btn small ghost" onClick={() => void act(r.id, "keep")}>Keep</button></> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="muted">No reports.</p>}
    </div>
  );
}
