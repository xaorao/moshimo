import { Suspense } from "react";
import { notFound } from "next/navigation";
import { FLAGSHIPS, flagshipBySlug } from "@/worlds/flagships";
import { Workspace } from "@/components/workspace";
import { WorldSkeleton } from "@/components/world-skeleton";

export function generateStaticParams() {
  return FLAGSHIPS.map((f) => ({ slug: f.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const f = flagshipBySlug(slug);
  return { title: f ? `${f.title} — Moshimo` : "Moshimo", description: f?.prompt };
}

async function Flagship({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const f = flagshipBySlug(slug);
  if (!f) notFound();
  return <Workspace program={f.program} flagship={f.slug} />;
}

export default function FlagshipPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<WorldSkeleton label="Opening the world…" />}>
      <Flagship params={params} />
    </Suspense>
  );
}
