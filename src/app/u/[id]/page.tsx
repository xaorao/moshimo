import { Suspense } from "react";
import { TopBar } from "@/components/topbar";
import { Profile } from "./profile";

export const metadata = { title: "Profile — Moshimo" };

export default async function ProfilePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="m-app">
      <TopBar />
      <main className="m-home">
        <Suspense fallback={<p className="muted">Loading…</p>}>
          <Profile params={params} />
        </Suspense>
      </main>
    </div>
  );
}
