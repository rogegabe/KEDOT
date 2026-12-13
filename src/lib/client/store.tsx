"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Snapshot } from "../types";
import { api, ApiError } from "./api";
import { localDate, localTime, toMin } from "../domain/time";

type Status = "loading" | "ready" | "error";

interface StoreValue {
  data: Snapshot | null;
  status: Status;
  error: string | null;
  reload: () => Promise<void>;
  /** Executa uma ação no servidor, recarrega os dados e mostra o retorno ao usuário. */
  run: <T>(fn: () => Promise<T>, opts?: { success?: string; saved?: boolean }) => Promise<T | undefined>;
  toast: (msg: string, kind?: "info" | "error") => void;
  showSaved: () => void;
  today: string;
  nowMin: number;
}

const Ctx = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Snapshot | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<{ msg: string; kind: "info" | "error" } | null>(null);
  const [saved, setSaved] = useState(0);
  const [clock, setClock] = useState(() => Date.now());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const reload = useCallback(async () => {
    // Somente em desenvolvimento: ?simular=erro|carregando para conferir esses estados.
    if (process.env.NODE_ENV !== "production") {
      const sim = new URLSearchParams(window.location.search).get("simular");
      if (sim === "carregando") return;
      if (sim === "erro") {
        setError("Sem conexão. Verifique a internet e tente de novo. (simulado)");
        setStatus("error");
        return;
      }
    }
    try {
      const snap = await api<Snapshot>("/api/bootstrap");
      setData(snap);
      setStatus("ready");
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Não foi possível carregar seus dados");
      setStatus((s) => (s === "ready" ? "ready" : "error"));
    }
  }, []);

  useEffect(() => {
    reload();
    const onFocus = () => reload();
    window.addEventListener("focus", onFocus);
    const tick = setInterval(() => setClock(Date.now()), 30_000);
    return () => {
      window.removeEventListener("focus", onFocus);
      clearInterval(tick);
    };
  }, [reload]);

  const toast = useCallback((msg: string, kind: "info" | "error" = "info") => {
    setToastMsg({ msg, kind });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToastMsg(null), kind === "error" ? 5000 : 2600);
  }, []);

  const showSaved = useCallback(() => {
    setSaved((n) => n + 1);
    setTimeout(() => setSaved(0), 2200);
  }, []);

  const run = useCallback(
    async <T,>(fn: () => Promise<T>, opts: { success?: string; saved?: boolean } = {}) => {
      try {
        const result = await fn();
        await reload();
        if (opts.saved) showSaved();
        else if (opts.success) toast(opts.success);
        return result;
      } catch (err) {
        toast(err instanceof Error ? err.message : "Algo deu errado", "error");
        return undefined;
      }
    },
    [reload, toast, showSaved],
  );

  const tz = data?.settings.timezone ?? "America/Maceio";
  const value = useMemo<StoreValue>(
    () => ({
      data, status, error, reload, run, toast, showSaved,
      today: localDate(new Date(clock), tz),
      nowMin: toMin(localTime(new Date(clock), tz)),
    }),
    [data, status, error, reload, run, toast, showSaved, clock, tz],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      {saved > 0 && (
        <div className="saved-toast" role="status" key={saved}>
          <span className="mint-dot" /> Ponto salvo
        </div>
      )}
      {toastMsg && !saved && (
        <div className={`toast ${toastMsg.kind === "error" ? "error" : ""}`} role={toastMsg.kind === "error" ? "alert" : "status"}>
          {toastMsg.msg}
        </div>
      )}
    </Ctx.Provider>
  );
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStore fora do StoreProvider");
  return v;
}

/** Garante dados carregados; páginas usam isto e tratam os estados de carregando/erro com <Loadable>. */
export function useSnapshot() {
  const s = useStore();
  return s;
}
