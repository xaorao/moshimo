import { isHidden } from "@/server/visibility";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TopBar } from "@/components/topbar";
import { docs } from "@/server/docs";
import { worldStore } from "@/server/store";
import { flagshipBySlug } from "@/worlds/flagships";
import type { Collection } from "@/server/community";
import type { User } from "@/server/session";

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await docs().get<Collection>("collections", id);
  if (!c) notFound();
  const owner = await docs().get<User>("users", c.ownerId);
  const items = await Promise.all(c.worldIds.map(async (w) => {
    const f = flagshipBySlug(w);
    if (f) return { id: w, title: f.title, href: `/f/${w}`, mode: "understand", note: f.blurb };
    const r = (await isHidden(w)) ? null : await worldStore().get(w);
    return r ? { id: w, title: r.title, href: `/w/${w}`, mode: r.mode, note: r.prompt } : null;
  }));
  return (
    <div className="m-panel-page">
      <h1 className="display m-page-title">{c.title}</h1>
      <p className="muted">A collection by {owner ? <Link href={`/u/${owner.id}`}>{owner.name}</Link> : "someone"}</p>
      <ul className="m-index">
        {items.filter(Boolean).map((w) => (
          <li key={w!.id}>
            <Link href={w!.href} className="m-index-card">
              <span className={`m-mode ${w!.mode}`}>{w!.mode}</span>
              <span className="m-card-title">{w!.title}</span>
              {w!.note ? <span className="muted m-small">{w!.note.slice(0, 120)}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
      {!items.filter(Boolean).length ? <p className="muted">This collection is empty.</p> : null}
    </div>
  );
}

export default function CollectionPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="m-app">
      <TopBar />
      <main className="m-home">
        <Suspense fallback={<p className="muted">Loading…</p>}>
          <Body params={params} />
        </Suspense>
      </main>
    </div>
  );
}
