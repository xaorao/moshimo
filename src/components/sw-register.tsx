"use client";

import { useEffect } from "react";

export function ServiceWorker() {
  useEffect(() => {
    if ((process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_SW_DEV !== "1") || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);
  return null;
}
