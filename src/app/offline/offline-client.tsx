"use client";

import { useBrowserValue } from "@/lib/browser";
import { TopBar } from "@/components/topbar";
import { YourWorlds } from "@/components/home/your-worlds";
import { Workspace } from "@/components/workspace";
import { readLocal, type LocalWorld } from "@/lib/saved";

export function OfflineClient() {
  const world = useBrowserValue<LocalWorld | null | undefined>(
    "offline-world",
    () => {
      const id = new URLSearchParams(location.search).get("w");
      return id ? readLocal(id) : null;
    },
    undefined,
  );
  if (world === undefined) return null;
  if (world) return <Workspace program={world.program} initialState={world.state} worldId={world.id} />;
  return (
    <div className="m-app">
      <TopBar />
      <main className="m-home m-page">
        <h1 className="display m-page-title">You are offline</h1>
        <p className="muted">Building new worlds needs a connection. Worlds you have opened on this device still work: the engines run here.</p>
        <YourWorlds all />
      </main>
    </div>
  );
}
