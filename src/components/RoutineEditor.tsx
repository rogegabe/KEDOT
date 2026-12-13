"use client";
import { useState } from "react";
import { useStore } from "@/lib/client/store";
import { api } from "@/lib/client/api";
import { formatWeekdays, WEEKDAY_SHORT } from "@/lib/domain/routines";
import type { Routine } from "@/lib/types";
import { IconClose } from "./Icons";

/** Rotina fixa: compromissos que se repetem e entram no planejamento de cada dia. */
export function RoutineEditor({ routines }: { routines: Routine[] }) {
  const { run, toast } = useStore();
  const [f, setF] = useState({ title: "", weekdays: [1, 2, 3, 4, 5] as number[], start_time: "", end_time: "" });
  const sorted = [...routines].sort((a, b) => a.start_time.localeCompare(b.start_time));

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!f.title || !f.start_time || !f.end_time || !f.weekdays.length) return toast("Preencha nome, dias, início e fim", "error");
    const ok = await run(() => api("/api/data/routines", { body: { ...f, active: true } }), { success: "Rotina adicionada" });
    if (ok) setF({ ...f, title: "", start_time: "", end_time: "" });
  }

  const toggleDay = (d: number) =>
    setF((x) => ({ ...x, weekdays: x.weekdays.includes(d) ? x.weekdays.filter((y) => y !== d) : [...x.weekdays, d].sort() }));

  return (
    <div className="card stack">
      {sorted.length === 0 && <p className="small muted">Nenhuma rotina ainda. Ela entra sozinha no planejamento de cada dia.</p>}
      {sorted.length > 0 && (
        <ul className="list">
          {sorted.map((r) => (
            <li key={r.id} className="spread" style={{ padding: "8px 0", opacity: r.active ? 1 : 0.55 }}>
              <span className="grow" style={{ minWidth: 0 }}>
                <span style={{ fontWeight: 500 }}>{r.title}</span>
                <span className="tiny muted" style={{ display: "block" }}>
                  {formatWeekdays(r.weekdays)} · {r.start_time}–{r.end_time}{r.active ? "" : " · pausada"}
                </span>
              </span>
              <button
                className="btn btn-text btn-small"
                onClick={() => run(() => api(`/api/data/routines/${r.id}`, { method: "PATCH", body: { active: !r.active } }), { success: r.active ? "Rotina pausada" : "Rotina retomada" })}
              >
                {r.active ? "Pausar" : "Retomar"}
              </button>
              <button className="btn btn-text" aria-label={`Remover ${r.title}`} onClick={() => run(() => api(`/api/data/routines/${r.id}`, { method: "DELETE" }), { success: "Rotina removida" })}>
                <IconClose className="i" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="stack">
        <input className="input" placeholder="Nova rotina (ex.: Academia)" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} aria-label="Nome da rotina" />
        <div className="row wrap" role="group" aria-label="Dias da semana" style={{ gap: 6 }}>
          {WEEKDAY_SHORT.map((label, d) => (
            <button
              type="button"
              key={label}
              className={`btn btn-small ${f.weekdays.includes(d) ? "btn-dark" : "btn-ghost"}`}
              aria-pressed={f.weekdays.includes(d)}
              onClick={() => toggleDay(d)}
              style={{ minWidth: 46, padding: "6px 8px" }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="grid-2">
          <input className="input" type="time" aria-label="Início" value={f.start_time} onChange={(e) => setF({ ...f, start_time: e.target.value })} />
          <input className="input" type="time" aria-label="Fim" value={f.end_time} onChange={(e) => setF({ ...f, end_time: e.target.value })} />
        </div>
        <button className="btn btn-ghost btn-small">Adicionar rotina</button>
      </form>
    </div>
  );
}
