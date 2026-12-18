"use client";

import { useT } from "@/lib/i18n";

import Link from "next/link";
import { useBrowserValue } from "@/lib/browser";
import { listSaved, type SavedWorld } from "@/lib/saved";

export function YourWorlds({ all }: { all?: boolean }) {
  const t = useT();
  const list = useBrowserValue<SavedWorld[] | null>("saved-worlds", listSaved, null);
  if (list === null) return null;
  if (!list.length) {
    return all ? (
      <section className="m-shelf">
        <p className="muted">{t("home.empty")}</p>
        <Link className="btn" href="/">{t("home.build")}</Link>
      </section>
    ) : null;
  }
  const shown = all ? list : list.slice(0, 6);
  return (
    <section className="m-shelf" aria-labelledby="yours-h">
      <div className="m-section-head">
        <h2 id="yours-h" className="display">{t("home.yours")}</h2>
        {!all && list.length > 6 ? <Link href="/library" className="m-small">{t("home.all")} {list.length}</Link> : null}
      </div>
      <ul className="m-index">
        {shown.map((w) => (
          <li key={w.id}>
            <Link href={typeof navigator !== "undefined" && !navigator.onLine ? `/offline?w=${w.id}` : `/w/${w.id}`} className="m-index-card">
              <span className={`m-mode ${w.mode}`}>{w.mode}</span>
              <span className="m-card-title">{w.title || "Untitled world"}</span>
              <span className="muted m-small">{t("home.saved")} {new Date(w.savedAt).toLocaleDateString()}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
