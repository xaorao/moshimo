import Link from "next/link";
import { TopBar } from "@/components/topbar";

export const metadata = { title: "Not found — Moshimo" };

export default function NotFound() {
  return (
    <div className="m-app">
      <TopBar />
      <main className="m-home m-page">
        <h1 className="display m-page-title">Nothing here</h1>
        <p className="m-missing-text">This world, page or profile does not exist, or its link was mistyped.</p>
        <div className="m-missing-actions">
          <Link className="btn primary" href="/">Build a world</Link>
          <Link className="btn" href="/discover">Explore worlds</Link>
        </div>
      </main>
    </div>
  );
}
