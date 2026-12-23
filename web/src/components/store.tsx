"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, ApiError, type Report } from "@/lib/api";

type Store = {
  signedIn: boolean | null; days: number; report: Report | null; error: string; loading: boolean;
  setDays: (n: number) => void; reload: () => Promise<void>; signIn: (key: string) => Promise<void>; signOut: () => Promise<void>;
};
const Ctx = createContext<Store | null>(null);
export const useStore = () => useContext(Ctx)!;

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [days, setDaysState] = useState(7);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async (n: number) => {
    const id = ++latest.current;
    setLoading(true);
    setError("");
    try {
      const r = await api<Report>(`/v1/report?days=${n}`);
      if (id === latest.current) setReport(r);
    } catch (e) {
      if (id !== latest.current) return;
      if (e instanceof ApiError && e.status === 401) { setSignedIn(false); setReport(null); }
      else setError((e as Error).message);
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, []);

  const check = useCallback(() => {
    setError("");
    api<{ signed_in: boolean }>("/v1/web/session").then((s) => setSignedIn(s.signed_in)).catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    const saved = Number(localStorage.getItem("ampli-days"));
    if ([7, 30, 90].includes(saved)) setDaysState(saved);
    check();
  }, [check]);
  useEffect(() => { if (signedIn) void load(days); }, [signedIn, days, load]);

  const value: Store = {
    signedIn, days, report, error, loading,
    setDays: (n) => { localStorage.setItem("ampli-days", String(n)); setDaysState(n); },
    reload: async () => { if (signedIn) await load(days); else check(); },
    signIn: async (token) => { await api("/v1/web/login", "POST", { token }); setSignedIn(true); },
    signOut: async () => { await api("/v1/web/logout", "POST"); setSignedIn(false); setReport(null); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
