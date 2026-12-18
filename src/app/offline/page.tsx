import { Suspense } from "react";
import { OfflineClient } from "./offline-client";

export const metadata = { title: "Offline — Moshimo" };

export default function Offline() {
  return (
    <Suspense fallback={null}>
      <OfflineClient />
    </Suspense>
  );
}
