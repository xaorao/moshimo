"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Renderer } from "@openuidev/react-lang";
import type { OpenUIError, ParseResult } from "@openuidev/lang-core";
import { useStore } from "zustand";
import { worldLibrary } from "@/world/library";
import { WorldMetaContext, WorldStoreContext } from "@/world/views/context";
import { createWorldStore, primaryDuration, type WorldStore } from "@/world/runtime";
import { Timeline } from "./timeline";

export interface WorldShellProps {
  program: string;
  streaming: boolean;
  initialState?: Record<string, unknown>;
  onState?: (state: Record<string, unknown>) => void;
  onParse?: (r: ParseResult | null) => void;
  onErrors?: (errors: OpenUIError[]) => void;
  store?: WorldStore;
  compact?: boolean;
  hideTimeline?: boolean;
  label?: string;
  worldId?: string;
}

export function usePlayback(store: WorldStore) {
  const playing = useStore(store, (s) => s.playing);
  const engines = useStore(store, (s) => s.engines);
  const duration = primaryDuration(engines);
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (!playing || duration <= 0) {
      last.current = null;
      return;
    }
    let raf = 0;
    const tick = (now: number) => {
      const st = store.getState();
      if (last.current !== null) {
        const dt = (now - last.current) / 1000;
        const next = st.progress + (dt * st.speed) / duration;
        if (next >= 1) {
          st.setProgress(1);
          st.pause();
          last.current = null;
          return;
        }
        st.setProgress(next);
      }
      last.current = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, duration, store]);
}

export function WorldShell({ program, streaming, initialState, onState, onParse, onErrors, store: external, compact, hideTimeline, label, worldId }: WorldShellProps) {
  const liveState = useRef<Record<string, unknown>>(initialState ?? {});
  const meta = useMemo(() => ({ worldId, program, stateNow: () => liveState.current }), [worldId, program]);
  const [own] = useState(() => createWorldStore());
  const store = external ?? own;
  usePlayback(store);
  const ready = useStore(store, (s) => Object.values(s.engines).some((e) => e.status === "ready") && primaryDuration(s.engines) > 0);
  const timeless = useStore(store, (s) => {
    const all = Object.values(s.engines);
    return all.length > 0 && all.every((e) => e.status !== "running") && primaryDuration(s.engines) <= 0;
  });
  useEffect(() => {
    if (timeless && !streaming) store.getState().setProgress(1);
  }, [timeless, streaming, store]);
  const autoplayed = useRef(false);
  useEffect(() => {
    if (!streaming && ready && !autoplayed.current && !compact) {
      autoplayed.current = true;
      store.getState().setProgress(0);
      store.getState().play();
    }
  }, [streaming, ready, store, compact]);
  const initial = useMemo(() => initialState, [initialState]);
  const handleParse = (r: ParseResult | null) => {
    const engines = r?.root?.props?.engines;
    if (Array.isArray(engines)) {
      for (const e of engines) {
        if (e && typeof e === "object" && (e as { type?: string }).type === "element") {
          const el = e as { props: Record<string, unknown> };
          const id = typeof el.props.id === "string" ? el.props.id : null;
          if (id) store.getState().setAst(id, el);
        }
      }
    }
    onParse?.(r);
  };
  return (
    <WorldMetaContext.Provider value={meta}>
    <WorldStoreContext.Provider value={store}>
      <div className={`m-shell${compact ? " compact" : ""}`} aria-label={label}>
        <Renderer
          library={worldLibrary}
          response={program}
          isStreaming={streaming}
          initialState={initial}
          onStateUpdate={(st) => {
            liveState.current = st;
            onState?.(st);
          }}
          onParseResult={handleParse}
          onError={onErrors}
        />
        {hideTimeline ? null : <Timeline store={store} compact={compact} />}
      </div>
    </WorldStoreContext.Provider>
    </WorldMetaContext.Provider>
  );
}
