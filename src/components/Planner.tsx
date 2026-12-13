"use client";
import { useMemo, useState } from "react";
import { api, ApiError, type Issue } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import { projectOf } from "@/lib/client/selectors";
import { addDays, formatDateLong, formatDateShort, formatDuration, fromMin, toMin } from "@/lib/domain/time";
import { commitmentsOn } from "@/lib/domain/routines";
import type { Plan, PlanBlock, Snapshot, Unscheduled } from "@/lib/types";
import { Sheet } from "./ui";
import { IconClose, IconSparkle } from "./Icons";

/** Folha “Planejar com IA”: tempo disponível + compromissos fixos → rascunho. */
export function PlanSheet({ data, onClose }: { data: Snapshot; onClose: () => void }) {
  const { today, nowMin, run, toast } = useStore();
  const [date, setDate] = useState(today);
  const isToday = date === today;
  const startDefault = isToday ? fromMin(Math.max(toMin(data.settings.day_start), Math.ceil(nowMin / 15) * 15)) : data.settings.day_start;
  const [start, setStart] = useState(startDefault);
  const [end, setEnd] = useState(data.settings.day_end > startDefault ? data.settings.day_end : "23:00");
  const [ev, setEv] = useState({ title: "", start_time: "", end_time: "" });
  const [busy, setBusy] = useState(false);
  const events = commitmentsOn(date, data.events, data.routines);

  async function addEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!ev.title || !ev.start_time || !ev.end_time) return toast("Preencha nome, início e fim", "error");
    const ok = await run(() => api("/api/data/events", { body: { ...ev, date } }), { success: "Compromisso adicionado" });
    if (ok) setEv({ title: "", start_time: "", end_time: "" });
  }

  async function generate() {
    setBusy(true);
    const r = await run(() => api<{ ai_error: string | null }>("/api/plan", { body: { date, window_start: start, window_end: end } }));
    setBusy(false);
    if (r) {
      toast(r.ai_error ? `Rascunho criado sem IA (${r.ai_error})` : "Rascunho pronto para revisão");
      onClose();
    }
  }

  return (
    <Sheet title="Planejar com IA" onClose={onClose}>
      <div className="stack">
        <div className="row" role="radiogroup" aria-label="Dia">
          {[today, addDays(today, 1)].map((d, i) => (
            <button
              key={d}
              className={`btn btn-small ${date === d ? "btn-dark" : "btn-ghost"}`}
              onClick={() => {
                setDate(d);
                if (d !== today) setStart(data.settings.day_start);
                else setStart(startDefault);
              }}
              role="radio"
              aria-checked={date === d}
            >
              {i === 0 ? "Hoje" : "Amanhã"} · {formatDateShort(d)}
            </button>
          ))}
        </div>

        <div>
          <p className="label" style={{ marginBottom: 6 }}>Tempo disponível</p>
          <div className="grid-2">
            <label className="field"><span className="tiny">Das</span><input className="input" type="time" value={start} onChange={(e) => setStart(e.target.value)} /></label>
            <label className="field"><span className="tiny">Até</span><input className="input" type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
          </div>
        </div>

        <div className="card" style={{ padding: 12 }}>
          <p className="label" style={{ marginBottom: 4 }}>Compromissos fixos</p>
          {events.length === 0 && <p className="small muted">Nenhum compromisso neste dia.</p>}
          <ul className="list">
            {events.map((e) => (
              <li key={e.id} className="spread" style={{ padding: "8px 0" }}>
                <span><span className="mono small muted">{e.start_time}–{e.end_time}</span> {e.title}</span>
                {e.source === "routine" ? (
                  <span className="chip">rotina</span>
                ) : (
                  <button className="btn-text btn" aria-label={`Remover ${e.title}`} onClick={() => run(() => api(`/api/data/events/${e.id}`, { method: "DELETE" }), { success: "Compromisso removido" })}>
                    <IconClose className="i" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          <form onSubmit={addEvent} className="stack" style={{ marginTop: 8 }}>
            <input className="input" placeholder="Novo compromisso (ex.: Reunião)" value={ev.title} onChange={(e) => setEv({ ...ev, title: e.target.value })} />
            <div className="grid-2">
              <input className="input" type="time" aria-label="Início" value={ev.start_time} onChange={(e) => setEv({ ...ev, start_time: e.target.value })} />
              <input className="input" type="time" aria-label="Fim" value={ev.end_time} onChange={(e) => setEv({ ...ev, end_time: e.target.value })} />
            </div>
            <button className="btn btn-ghost btn-small">Adicionar compromisso</button>
          </form>
        </div>

        <p className="small muted">
          A IA ordena as tarefas abertas por prazo, prioridade, duração e dependências. O servidor encaixa os blocos sem sobreposição e sugere outro dia para o que não couber. Nada muda até você aprovar.
        </p>
        <button className="btn btn-primary btn-block" onClick={generate} disabled={busy}>
          <IconSparkle className="i" /> {busy ? "Montando o plano…" : "Gerar rascunho"}
        </button>
      </div>
    </Sheet>
  );
}

/** Revisão do rascunho: editar horários, trocar prioridades, reagendar e aprovar. */
export function DraftReview({ data, plan }: { data: Snapshot; plan: Plan }) {
  const { run, toast } = useStore();
  const [blocks, setBlocks] = useState<PlanBlock[]>(plan.blocks);
  const [focus, setFocus] = useState<string[]>(plan.focus);
  const [unscheduled, setUnscheduled] = useState<Unscheduled[]>(plan.unscheduled);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [busy, setBusy] = useState(false);
  const task = (id: string) => data.tasks.find((t) => t.id === id);
  const sorted = useMemo(() => [...blocks].sort((a, b) => a.start.localeCompare(b.start)), [blocks]);
  const events = commitmentsOn(plan.date, data.events, data.routines);
  const dirty = JSON.stringify([blocks, focus, unscheduled]) !== JSON.stringify([plan.blocks, plan.focus, plan.unscheduled]);

  const setStart = (id: string, start: string) => {
    const t = task(id);
    if (!t || !start) return;
    setBlocks((bs) => bs.map((b) => (b.task_id === id ? { ...b, start, end: fromMin(toMin(start) + t.duration_min) } : b)));
  };
  const toggleFocus = (id: string) =>
    setFocus((f) => (f.includes(id) ? f.filter((x) => x !== id) : f.length >= 3 ? (toast("Escolha no máximo 3 prioridades", "error"), f) : [...f, id]));
  const reschedule = (id: string) => {
    setBlocks((bs) => bs.filter((b) => b.task_id !== id));
    setFocus((f) => f.filter((x) => x !== id));
    setUnscheduled((u) => [...u, { task_id: id, suggested_date: addDays(plan.date, 1), reason: "Reagendada por você" }]);
  };
  const bringBack = (id: string) => {
    const t = task(id);
    if (!t) return;
    const lastEnd = Math.max(toMin(plan.window_start), ...blocks.map((b) => toMin(b.end)));
    setUnscheduled((u) => u.filter((x) => x.task_id !== id));
    setBlocks((bs) => [...bs, { task_id: id, start: fromMin(lastEnd), end: fromMin(lastEnd + t.duration_min) }]);
  };

  async function save(): Promise<boolean> {
    try {
      await api(`/api/plan/${plan.id}`, { method: "PATCH", body: { blocks, focus, unscheduled } });
      setIssues([]);
      return true;
    } catch (err) {
      if (err instanceof ApiError) {
        setIssues(err.issues);
        toast(err.message, "error");
      }
      return false;
    }
  }

  async function approve() {
    setBusy(true);
    if (dirty && !(await save())) return setBusy(false);
    await run(() => api(`/api/plan/${plan.id}`, { method: "POST" }), { success: "Plano aprovado. Lembretes atualizados." });
    setBusy(false);
  }

  return (
    <div className="card" style={{ borderColor: "var(--petroleo)" }}>
      <div className="spread" style={{ marginBottom: 6 }}>
        <div>
          <span className="chip dark">Rascunho</span>{" "}
          <span className="small muted">{formatDateLong(plan.date)} · {plan.window_start}–{plan.window_end}</span>
        </div>
        {!plan.ai_generated && <span className="chip warn">sem IA</span>}
      </div>
      {plan.rationale && <p className="small muted" style={{ marginBottom: 10 }}>{plan.rationale}</p>}

      {sorted.length === 0 && <p className="small muted">Nenhum bloco coube no tempo disponível.</p>}
      <ul className="list">
        {sorted.map((b) => {
          const t = task(b.task_id);
          if (!t) return null;
          const p = projectOf(data, t);
          const isFocus = focus.includes(b.task_id);
          const problem = issues.find((i) => i.task_id === b.task_id);
          return (
            <li key={b.task_id} style={{ padding: "10px 0" }}>
              <div className="row" style={{ alignItems: "flex-start" }}>
                <input
                  className="input mono"
                  type="time"
                  aria-label={`Início de ${t.title}`}
                  value={b.start}
                  onChange={(e) => setStart(b.task_id, e.target.value)}
                  style={{ width: 112, minHeight: 40, padding: "6px 8px" }}
                />
                <div className="grow">
                  <p style={{ fontWeight: 500 }}>{t.title}</p>
                  <p className="tiny muted">{p?.name ?? "Sem projeto"} · {formatDuration(t.duration_min)} · até {b.end}</p>
                  {problem && <p className="tiny form-error">{problem.message}</p>}
                </div>
              </div>
              <div className="row" style={{ marginTop: 6, marginLeft: 120 }}>
                <button className={`btn btn-small ${isFocus ? "btn-dark" : "btn-ghost"}`} onClick={() => toggleFocus(b.task_id)} aria-pressed={isFocus}>
                  {isFocus ? "Prioridade" : "Marcar prioridade"}
                </button>
                <button className="btn btn-small btn-text" onClick={() => reschedule(b.task_id)}>Reagendar</button>
              </div>
            </li>
          );
        })}
      </ul>

      {events.length > 0 && (
        <p className="tiny muted" style={{ marginTop: 6 }}>
          Compromissos: {events.map((e) => `${e.title} ${e.start_time}–${e.end_time}`).join(" · ")}
        </p>
      )}

      {unscheduled.length > 0 && (
        <>
          <hr className="divider" />
          <p className="label" style={{ marginBottom: 6 }}>Fica para outro dia</p>
          <ul className="list">
            {unscheduled.map((u) => {
              const t = task(u.task_id);
              if (!t) return null;
              return (
                <li key={u.task_id} style={{ padding: "8px 0" }}>
                  <p style={{ fontWeight: 500 }}>{t.title}</p>
                  <p className="tiny muted">{u.reason} · {formatDuration(t.duration_min)}</p>
                  <div className="row" style={{ marginTop: 6 }}>
                    <input
                      className="input"
                      type="date"
                      aria-label={`Nova data para ${t.title}`}
                      value={u.suggested_date}
                      min={addDays(plan.date, 1)}
                      onChange={(e) => setUnscheduled((list) => list.map((x) => (x.task_id === u.task_id ? { ...x, suggested_date: e.target.value } : x)))}
                      style={{ width: 170, minHeight: 40, padding: "6px 8px" }}
                    />
                    <button className="btn btn-small btn-text" onClick={() => bringBack(u.task_id)}>Trazer para este dia</button>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {issues.length > 0 && (
        <div className="notice warn" role="alert" style={{ marginTop: 10 }}>
          <div>{issues.filter((i) => i.severity === "error").map((i) => <div key={i.message}>{i.message}</div>)}</div>
        </div>
      )}

      <div className="btn-stack inline-desktop" style={{ marginTop: 14 }}>
        <button className="btn btn-primary" onClick={approve} disabled={busy}>
          {busy ? "Aprovando…" : "Aprovar plano"}
        </button>
        {dirty && (
          <button className="btn btn-ghost" onClick={() => run(async () => { if (!(await save())) throw new Error("Corrija os conflitos"); }, { success: "Rascunho salvo" })}>
            Salvar rascunho
          </button>
        )}
        <button className="btn btn-text" onClick={() => run(() => api(`/api/plan/${plan.id}`, { method: "DELETE" }), { success: "Rascunho descartado" })}>
          Descartar
        </button>
      </div>
    </div>
  );
}
