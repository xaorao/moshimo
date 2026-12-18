import { TopBar } from "./topbar";

export function WorldSkeleton({ label }: { label: string }) {
  return (
    <div className="m-app">
      <TopBar />
      <main className="m-main">
        <div className="m-progress" role="status" aria-live="polite">
          <span className="m-progress-dot" aria-hidden="true" />
          {label}
        </div>
      </main>
    </div>
  );
}
