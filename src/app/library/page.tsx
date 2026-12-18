import { TopBar } from "@/components/topbar";
import { YourWorlds } from "@/components/home/your-worlds";

export const metadata = { title: "Your worlds — Moshimo" };

export default function Library() {
  return (
    <div className="m-app">
      <TopBar />
      <main className="m-home m-page">
        <h1 className="display m-page-title">Your worlds</h1>
        <YourWorlds all />
      </main>
    </div>
  );
}
