import { Suspense } from "react";
import { notFound } from "next/navigation";
import { worldStore } from "@/server/store";
import { Workspace } from "@/components/workspace";
import { WorldSkeleton } from "@/components/world-skeleton";
import { currentUser } from "@/server/session";
import { docs } from "@/server/docs";
import { TopBar } from "@/components/topbar";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await worldStore().get(id);
  return { title: r ? `${r.title} — Moshimo` : "Moshimo", description: r?.prompt || undefined };
}

async function Saved({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const store = worldStore();
  const r = await store.get(id);
  if (!r) notFound();
  const me = await currentUser();
  const owned = !!me && !!r.ownerId && me.id === r.ownerId;
  const hidden = await docs().get("hiddenworlds", id);
  if (hidden && !owned) {
    return (
      <div className="m-app">
        <TopBar />
        <main className="m-main">
          <p className="m-asked display">This world was removed after a report.</p>
        </main>
      </div>
    );
  }
  await store.bump(id, "views");
  return <Workspace program={r.program} initialState={r.state} worldId={r.id} parentId={r.parentId} published={r.published} owned={owned} />;
}

export default function SavedWorld({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<WorldSkeleton label="Opening the saved world…" />}>
      <Saved params={params} />
    </Suspense>
  );
}
