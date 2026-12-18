"use client";

import { createContext, useContext } from "react";
import { useStore } from "zustand";
import type { WorldState, WorldStore } from "../runtime";

export const WorldStoreContext = createContext<WorldStore | null>(null);

export const WorldMetaContext = createContext<{ worldId?: string; program?: string; stateNow?: () => Record<string, unknown> }>({});

export function useWorldMeta() {
  return useContext(WorldMetaContext);
}

export function useWorldStore(): WorldStore {
  const s = useContext(WorldStoreContext);
  if (!s) throw new Error("World components must render inside a WorldStoreContext provider.");
  return s;
}

export function useWorld<T>(selector: (s: WorldState) => T): T {
  return useStore(useWorldStore(), selector);
}
