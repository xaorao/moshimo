import { TopBar } from "@/components/topbar";
import { Classes } from "./classes";

export const metadata = { title: "Classes — Moshimo" };

export default function ClassesPage() {
  return (
    <div className="m-app">
      <TopBar />
      <main className="m-home">
        <Classes />
      </main>
    </div>
  );
}
