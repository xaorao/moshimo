import { Suspense } from "react";
import Link from "next/link";
import { TopBar } from "@/components/topbar";
import { worldStore } from "@/server/store";
import { FLAGSHIPS } from "@/worlds/flagships";
import { docs } from "@/server/docs";

export const metadata = { title: "Discover — Moshimo" };

export default function Discover({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  return (
    <div className="m-app">
      <TopBar />
      <main className="m-home">
        <Suspense fallback={<p className="muted">Loading worlds…</p>}>
          <DiscoverBody searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

function dayNumber(): number {
  return Math.floor(Date.now() / 86400000);
}

async function DiscoverBody({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const hidden = new Set((await docs().list("hiddenworlds")).map((h) => h.id));
  const worlds = (await worldStore().listPublic(60, q)).filter((w) => !hidden.has(w.id)).slice(0, 48);
  const day = FLAGSHIPS[dayNumber() % FLAGSHIPS.length];
  return (
    <>
        <section className="m-discover-head">
          <h1 className="display m-page-title">Discover</h1>
          <form className="m-search" action="/discover">
            <input name="q" defaultValue={q ?? ""} placeholder="Search published worlds" aria-label="Search worlds" />
            <button className="btn small" type="submit">Search</button>
          </form>
        </section>
        <section className="m-daily">
          <span className="label">World of the day</span>
          <Link href={`/f/${day.slug}`} className="m-daily-link">
            <span className="display m-daily-title">{day.title}</span>
            <span className="muted">{day.prompt}</span>
          </Link>
        </section>
        <section className="m-shelf" aria-labelledby="pub-h">
          <div className="m-section-head">
            <h2 id="pub-h" className="display">{q ? `Worlds matching “${q}”` : "Published by people"}</h2>
          </div>
          {worlds.length ? (
            <ul className="m-index">
              {worlds.map((w) => (
                <li key={w.id}>
                  <Link href={`/w/${w.id}`} className="m-index-card">
                    <span className={`m-mode ${w.mode}`}>{w.mode}</span>
                    <span className="m-card-title">{w.title}</span>
                    {w.prompt ? <span className="muted m-small">“{w.prompt.slice(0, 120)}”</span> : null}
                    <span className="muted m-small">{w.views} {w.views === 1 ? "view" : "views"} · {w.remixes} {w.remixes === 1 ? "remix" : "remixes"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{q ? "No published world matches that yet." : "Nothing published yet. Save a world and press Publish to share it here."}</p>
          )}
        </section>
    </>
  );
}
