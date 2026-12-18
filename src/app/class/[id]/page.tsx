import { Suspense } from "react";
import { TopBar } from "@/components/topbar";
import { ClassRoom } from "./class-room";

export const metadata = { title: "Class — Moshimo" };

export default function ClassPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="m-app">
      <TopBar />
      <main className="m-home">
        <Suspense fallback={<p className="muted">Opening the class…</p>}>
          <ClassRoom params={params} />
        </Suspense>
      </main>
    </div>
  );
}
