"use client";

import { useBrowserValue } from "@/lib/browser";
import Link from "next/link";
import { Workspace } from "@/components/workspace";
import { TopBar } from "@/components/topbar";
import type { Attachment } from "@/lib/extract";

export function TryClient({ handoff, query }: { handoff?: string; query?: string }) {
  const data = useBrowserValue<{ prompt: string; attachments: Attachment[] } | null | "missing">(
    `try:${handoff ?? ""}:${query ?? ""}`,
    () => {
      if (query) return { prompt: query, attachments: [] };
      if (!handoff) return "missing";
      try {
        const raw = sessionStorage.getItem(`moshimo:try:${handoff}`);
        return raw ? (JSON.parse(raw) as { prompt: string; attachments: Attachment[] }) : "missing";
      } catch {
        return "missing";
      }
    },
    null,
  );
  if (data === null) return <div className="m-app"><TopBar /></div>;
  if (data === "missing") {
    return (
      <div className="m-app">
        <TopBar />
        <main className="m-main">
          <p className="m-asked display">This question is no longer here.</p>
          <Link className="btn primary" href="/">Ask again</Link>
        </main>
      </div>
    );
  }
  return <Workspace prompt={data.prompt} attachments={data.attachments} />;
}
