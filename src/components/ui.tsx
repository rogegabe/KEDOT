"use client";
import { useEffect } from "react";
import { useStore } from "@/lib/client/store";
import { IconClose } from "./Icons";
import type { Snapshot } from "@/lib/types";

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="grab" />
        <div className="sheet-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Fechar">
            <IconClose />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Skeleton({ h = 20, w = "100%", style }: { h?: number; w?: number | string; style?: React.CSSProperties }) {
  return <div className="skeleton" style={{ height: h, width: w, ...style }} aria-hidden />;
}

export function PageSkeleton() {
  return (
    <div className="stack" aria-busy="true" aria-label="Carregando">
      <Skeleton h={32} w="45%" />
      <Skeleton h={200} style={{ borderRadius: 20, marginTop: 8 }} />
      <Skeleton h={18} w="30%" style={{ marginTop: 20 }} />
      <Skeleton h={56} />
      <Skeleton h={56} />
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="error-box" role="alert">
      <h3 style={{ marginBottom: 6 }}>Não deu para carregar</h3>
      <p className="muted small" style={{ marginBottom: 16 }}>{message}</p>
      <button className="btn btn-dark" onClick={onRetry}>Tentar de novo</button>
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="card empty">
      <span className="mint-dot off" />
      <h3>{title}</h3>
      {children && <p className="small" style={{ marginBottom: action ? 14 : 0 }}>{children}</p>}
      {action}
    </div>
  );
}

/** Renderiza os filhos só com dados prontos; trata carregando e erro de forma uniforme. */
export function Loadable({ children }: { children: (data: Snapshot) => React.ReactNode }) {
  const { data, status, error, reload } = useStore();
  if (status === "loading" || (!data && status !== "error")) return <PageSkeleton />;
  if (status === "error" || !data) return <ErrorState message={error ?? "Erro desconhecido"} onRetry={reload} />;
  return <>{children(data)}</>;
}

export function ProgressBar({ ratio, label }: { ratio: number; label?: string }) {
  return (
    <div
      className="progress"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(ratio * 100)}
      aria-label={label}
    >
      <i style={{ width: `${Math.round(ratio * 100)}%` }} />
    </div>
  );
}

export function AiBadge() {
  const { data } = useStore();
  if (!data || data.ai_available) return null;
  return <span className="chip warn" title="Configure ANTHROPIC_API_KEY no servidor">IA indisponível</span>;
}
