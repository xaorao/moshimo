import { TopBar } from "@/components/topbar";
import { AiSettingsForm } from "./ai-settings-form";

export const metadata = { title: "Settings — Moshimo" };

export default function SettingsPage() {
  return (
    <div className="m-app">
      <TopBar />
      <main className="m-home">
        <AiSettingsForm />
      </main>
    </div>
  );
}
