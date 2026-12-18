"use client";

import { WorldShell } from "@/components/world-shell";

export function EmbedClient({ program, state, href }: { program: string; state?: Record<string, unknown>; href: string }) {
  return (
    <div className="m-embed">
      <WorldShell program={program} streaming={false} initialState={state} />
      <a className="m-embed-link" href={href} target="_blank" rel="noreferrer">
        Open in Moshimo <span aria-hidden="true">↗</span>
      </a>
    </div>
  );
}
