"use client";

import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();

export function announceBrowserChange() {
  for (const l of listeners) l();
}

function subscribeAll(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

const cache = new Map<string, { raw: string; value: unknown }>();

export function useBrowserValue<T>(id: string, read: () => T, server: T): T {
  return useSyncExternalStore(
    subscribeAll,
    () => {
      const value = read();
      const raw = JSON.stringify(value) ?? "undefined";
      const hit = cache.get(id);
      if (hit && hit.raw === raw) return hit.value as T;
      cache.set(id, { raw, value });
      return value;
    },
    () => server,
  );
}

export function useHydrated(): boolean {
  return useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
}
