import { TopBar } from "@/components/topbar";
import { AdminReports } from "./admin-reports";

export const metadata = { title: "Reports — Moshimo" };

export default function AdminPage() {
  return (
    <div className="m-app">
      <TopBar />
      <main className="m-home">
        <AdminReports />
      </main>
    </div>
  );
}
