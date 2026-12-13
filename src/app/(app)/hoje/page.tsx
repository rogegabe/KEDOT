"use client";
import Link from "next/link";
import { useState } from "react";
import { TopBar } from "@/components/AppShell";
import { AiBadge, Empty, Loadable } from "@/components/ui";
import { TaskActions } from "@/components/TaskActions";
import { DraftReview, PlanSheet } from "@/components/Planner";
import { TaskSheet } from "@/components/TaskForm";
import { IconPlus, IconSparkle } from "@/components/Icons";
import { useStore } from "@/lib/client/store";
import { api } from "@/lib/client/api";
import { checkpointFor, dayTotals, endOf, focusTasks, isOpen, nextBlock, projectOf, todayTasks } from "@/lib/client/selectors";
import { formatDateLong, formatDuration, toMin } from "@/lib/domain/time";
import { commitmentsOn } from "@/lib/domain/routines";
import type { Snapshot, Task } from "@/lib/types";

export default function HojePage() {
  const { today } = useStore();
  return (
    <>
      <TopBar title="Hoje" sub={formatDateLong(today)}>
        <AiBadge />
      </TopBar>
      <Loadable>{(data) => <Today data={data} />}</Loadable>
    </>
  );
}

function Today({ data }: { data: Snapshot }) {
  const { today, nowMin, run } = useStore();
  const [planning, setPlanning] = useState(false);
  const [creating, setCreating] = useState(false);
  const next = nextBlock(data, today, nowMin);
  const focus = focusTasks(data, today);
  const totals = dayTotals(data, today);
  const drafts = data.plans.filter((p) => p.status === "draft" && p.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const anyTasks = data.tasks.some(isOpen);
  const firstRun = !anyTasks && data.projects.length === 0;
  const list = todayTasks(data, today);

  return (
    <>
      {next ? (
        <NextBlock data={data} task={next} />
      ) : (
        <Empty
          title={list.length ? "Tudo feito por hoje" : "Nada planejado para hoje"}
          action={
            <div className="btn-stack">
              {firstRun && (
                <Link className="btn btn-primary" href="/sincronizar">
                  Começar pelo ChatGPT
                </Link>
              )}
              {anyTasks && (
                <button className="btn btn-primary" onClick={() => setPlanning(true)}>
                  <IconSparkle className="i" /> Planejar com IA
                </button>
              )}
              {firstRun && (
                <button className="btn btn-ghost" onClick={() => run(() => api("/api/demo", { body: {} }), { success: "Dados demonstrativos carregados" })}>
                  Ver com dados de exemplo
                </button>
              )}
              <Link className="btn btn-ghost" href="/caixa">Capturar uma ideia</Link>
            </div>
          }
        >
          {list.length
            ? "Registre onde parou nas tarefas concluídas ou planeje amanhã."
            : anyTasks
              ? "Você tem tarefas abertas. Diga quanto tempo tem e a IA monta um rascunho."
              : firstRun
                ? "Primeiro passo: peça ao ChatGPT um resumo dos seus projetos e da sua rotina e cole aqui. A Kedot monta tudo a partir disso."
                : "Comece capturando uma ideia ou criando um projeto."}
        </Empty>
      )}

      {drafts.map((p) => (
        <section className="section" key={p.id}>
          <DraftReview key={`${p.id}-${p.updated_at}`} data={data} plan={p} />
        </section>
      ))}

      {focus.length > 0 && (
        <section className="section">
          <div className="section-head"><h2>Prioridades</h2></div>
          <ol className="card list" style={{ padding: "4px 16px" }}>
            {focus.map((t, i) => {
              const p = projectOf(data, t);
              return (
                <li key={t.id}>
                  <Link href={`/tarefa/${t.id}`} className="item">
                    <span className="num">{i + 1}</span>
                    <span className="grow">
                      <span className="title" style={{ display: "block" }}>{t.title}</span>
                      <span className="meta">{p?.name ?? "Sem projeto"} · {formatDuration(t.duration_min)}{t.scheduled_start ? ` · ${t.scheduled_start}` : ""}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <section className="section">
        <div className="section-head">
          <h2>Linha do tempo</h2>
          <span className="small muted">
            Feito {formatDuration(totals.doneMin)} · previsto {formatDuration(totals.plannedMin)}
          </span>
        </div>
        <Timeline data={data} />
        <div className="btn-stack inline-desktop" style={{ marginTop: 12 }}>
          <button className="btn btn-dark" onClick={() => setPlanning(true)} disabled={!anyTasks && !data.events.length}>
            <IconSparkle className="i" /> Planejar com IA
          </button>
          <button className="btn btn-ghost" onClick={() => setCreating(true)}>
            <IconPlus className="i" /> Nova tarefa
          </button>
        </div>
      </section>

      {planning && <PlanSheet data={data} onClose={() => setPlanning(false)} />}
      {creating && <TaskSheet data={data} initial={{ scheduled_date: today }} onClose={() => setCreating(false)} />}
    </>
  );
}

function NextBlock({ data, task }: { data: Snapshot; task: Task }) {
  const p = projectOf(data, task);
  const cp = checkpointFor(data, task);
  const end = endOf(task);
  return (
    <section className="hero" aria-label="Próximo bloco de trabalho">
      <div className="spread">
        <span className="tiny" style={{ textTransform: "uppercase", letterSpacing: ".08em", color: "rgba(255,255,255,.6)" }}>
          {task.status === "doing" ? "Em andamento" : "Próximo bloco"}
        </span>
        {task.status === "doing" && <span className="mint-dot" aria-hidden />}
      </div>
      <h3>{task.title}</h3>
      <div className="meta">
        <span className="proj">{p?.name ?? "Sem projeto"}</span>
        {task.scheduled_start && <span className="mono">{task.scheduled_start}–{end}</span>}
        <span>{formatDuration(task.duration_min)}</span>
      </div>
      <div className="where">
        <div className="label">
          <span className={`mint-dot ${cp ? "" : "off"}`} style={cp ? undefined : { borderColor: "rgba(255,255,255,.5)" }} />
          {cp ? "Onde você parou" : "Sem ponto salvo"}
        </div>
        {cp ? cp.where_text || cp.pending_text || cp.done_text : "Ao terminar o bloco, salve onde parou para retomar sem reconstruir o contexto."}
      </div>
      <div className="btn-stack">
        <Link href={`/tarefa/${task.id}`} className="btn btn-primary btn-block">
          Continuar com IA
        </Link>
        <TaskActions task={task} tone="dark" />
      </div>
    </section>
  );
}

function Timeline({ data }: { data: Snapshot }) {
  const { today, nowMin } = useStore();
  type Row = { key: string; start: string; end: string; kind: "event" | "task"; title: string; sub: string; task?: Task };
  const rows: Row[] = [
    ...commitmentsOn(today, data.events, data.routines).map((e) => ({
      key: e.id, start: e.start_time, end: e.end_time, kind: "event" as const, title: e.title, sub: e.source === "routine" ? "Rotina" : "Compromisso",
    })),
    ...todayTasks(data, today)
      .filter((t) => t.scheduled_start)
      .map((t) => ({
        key: t.id, start: t.scheduled_start!, end: endOf(t)!, kind: "task" as const, title: t.title,
        sub: `${projectOf(data, t)?.name ?? "Sem projeto"} · ${formatDuration(t.duration_min)}`, task: t,
      })),
  ].sort((a, b) => a.start.localeCompare(b.start));
  const unscheduled = todayTasks(data, today).filter((t) => !t.scheduled_start);

  if (!rows.length && !unscheduled.length) {
    return <p className="card small muted">Sem compromissos nem blocos hoje.</p>;
  }
  const nowIndex = rows.findIndex((r) => toMin(r.start) > nowMin);

  return (
    <div className="card" style={{ padding: "6px 16px" }}>
      <ul className="timeline">
        {rows.map((r, i) => {
          const status = r.task?.status;
          const cls = status === "done" ? "done" : status === "doing" ? "doing" : "";
          return (
            <FragmentRow key={r.key} showNow={i === nowIndex}>
              <li className={cls}>
                <span className="t">{r.start}</span>
                <span className={`mark ${r.kind === "event" ? "event" : cls}`} />
                <div className="body">
                  {r.task ? (
                    <Link href={`/tarefa/${r.task.id}`} style={{ textDecoration: "none" }}>
                      <span className="title">{r.title}</span>
                    </Link>
                  ) : (
                    <span className="title">{r.title}</span>
                  )}
                  <div className="tiny muted">
                    {r.start}–{r.end} · {r.sub}
                    {status === "done" && " · concluída"}
                    {status === "doing" && " · em andamento"}
                    {status === "paused" && " · pausada"}
                  </div>
                </div>
              </li>
            </FragmentRow>
          );
        })}
        {nowIndex === -1 && rows.length > 0 && <NowLine />}
      </ul>
      {unscheduled.length > 0 && (
        <>
          <hr className="divider" />
          <p className="label" style={{ marginBottom: 4 }}>Hoje, sem horário</p>
          <ul className="list">
            {unscheduled.map((t) => (
              <li key={t.id}>
                <Link href={`/tarefa/${t.id}`} className="item" style={{ padding: "8px 0" }}>
                  <span className={`mint-dot ${t.status === "done" ? "" : "off"}`} />
                  <span className="grow title">{t.title}</span>
                  <span className="meta">{formatDuration(t.duration_min)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function NowLine() {
  const { nowMin } = useStore();
  const hh = String(Math.floor(nowMin / 60)).padStart(2, "0");
  const mm = String(nowMin % 60).padStart(2, "0");
  return (
    <li className="now-line" aria-label="Agora">
      <span className="t" style={{ color: "var(--petroleo)", fontWeight: 600 }}>{hh}:{mm}</span>
      <span className="bar" />
    </li>
  );
}

function FragmentRow({ showNow, children }: { showNow: boolean; children: React.ReactNode }) {
  return (
    <>
      {showNow && <NowLine />}
      {children}
    </>
  );
}
