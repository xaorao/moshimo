import { Suspense } from "react";
import { TryClient } from "./try-client";
import { WorldSkeleton } from "@/components/world-skeleton";

export const metadata = { title: "Building your world — Moshimo" };

async function Inner({ searchParams }: { searchParams: Promise<{ k?: string; q?: string }> }) {
  const { k, q } = await searchParams;
  return <TryClient handoff={k} query={q} />;
}

export default function TryPage({ searchParams }: { searchParams: Promise<{ k?: string; q?: string }> }) {
  return (
    <Suspense fallback={<WorldSkeleton label="Reading your question…" />}>
      <Inner searchParams={searchParams} />
    </Suspense>
  );
}
