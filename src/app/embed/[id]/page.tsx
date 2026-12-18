import { isHidden } from "@/server/visibility";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { worldStore } from "@/server/store";
import { flagshipBySlug } from "@/worlds/flagships";
import { EmbedClient } from "./embed-client";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const f = flagshipBySlug(id);
  if (f) return { title: `${f.title} — Moshimo` };
  const r = await worldStore().get(id);
  return { title: r ? `${r.title} — Moshimo` : "Moshimo" };
}

async function Inner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const f = flagshipBySlug(id);
  if (f) return <EmbedClient program={f.program} href={`/f/${f.slug}`} />;
  const r = await worldStore().get(id);
  if (!r || (await isHidden(id))) notFound();
  return <EmbedClient program={r.program} state={r.state} href={`/w/${r.id}`} />;
}

export default function Embed({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="m-note-block">Opening the world…</p>}>
      <Inner params={params} />
    </Suspense>
  );
}
