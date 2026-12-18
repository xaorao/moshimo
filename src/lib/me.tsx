"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

export interface Me {
  id: string;
  name: string;
  admin?: boolean;
}

const Ctx = createContext<{ me: Me | null; loaded: boolean; refresh: () => Promise<void> }>({ me: null, loaded: false, refresh: async () => undefined });

export function MeProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loaded, setLoaded] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/me", { cache: "no-store" });
      const d = (await r.json()) as { user: Me | null };
      setMe(d.user);
    } catch {
      setMe(null);
    } finally {
      setLoaded(true);
    }
  }, []);
  useEffect(() => {
    let live = true;
    fetch("/api/me", { cache: "no-store" })
      .then((r) => r.json() as Promise<{ user: Me | null }>)
      .then((d) => live && setMe(d.user))
      .catch(() => live && setMe(null))
      .finally(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, []);
  return <Ctx.Provider value={{ me, loaded, refresh }}>{children}</Ctx.Provider>;
}

export function useMe() {
  return useContext(Ctx);
}
