"use client";
import Link from "next/link";
import { use, useEffect, useMemo, useRef, useState } from "react";
import { Empty, Loadable } from "@/components/ui";
import { TaskActions } from "@/components/TaskActions";
import { TaskSheet } from "@/components/TaskForm";
import { CheckpointSheet } from "@/components/CheckpointSheet";
import { IconBack, IconBookmark, IconCopy, IconExternal, IconSparkle } from "@/components/Icons";
import { useStore } from "@/lib/client/store";
import { api } from "@/lib/client/api";
import { copyText } from "@/lib/client/clipboard";
import { ownCheckpoint, checkpointFor, projectOf, PRIORITY_LABEL, STATUS_LABEL, endOf } from "@/lib/client/selectors";
import { buildBasePrompt, DESTINATION_LABEL, newChatUrl, openUrlFor, resolveDestination } from "@/lib/domain/prompts";
import { formatDateShort, formatDuration } from "@/lib/domain/time";
import type { Destination, Snapshot, Task } from "@/lib/types";

export default function TarefaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <Loadable>
      {(data) => {
        const task = data.tasks.find((t) => t.id === id);
        if (!task) {
          return (
            <Empty title="Tarefa não encontrada" action={<Link href="/hoje" className="btn btn-ghost">Voltar para Hoje</Link>}>
              Ela pode ter sido removida.
            </Empty>
          );
        }
        return <ContinueWithAi data={data} task={task} />;
      }}
    </Loadable>
  );
}

function ContinueWithAi({ data, task }: { data: Snapshot; task: Task }) {
  const { toast, run } = useStore();
  const project = projectOf(data, task);
  const own = ownCheckpoint(data, task);
  const last = checkpointFor(data, task);
  const dest = resolveDestination(task, project);
  const base = useMemo(
    () => buildBasePrompt({
      task, project,
      deliverables: data.deliverables.filter((d) => d.project_id === task.project_id),
      checkpoints: data.checkpoints.filter((c) => c.task_id === task.id || (task.project_id && c.project_id === task.project_id)),
    }),
    [task, project, data.deliverables, data.checkpoints],
  );

  const [prompt, setPrompt] = useState((own?.ai_generated && own.next_prompt) || base);
  const [state, setState] = useState<"loading" | "ai" | "base" | "error">("loading");
  const [aiError, setAiError] = useState<string | null>(null);
  const [edited, setEdited] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [link, setLink] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  const editedRef = useRef(false);
  editedRef.current = edited;

  async function generate() {
    setState("loading");
    try {
      const r = await api<{ prompt: string; ai: boolean; ai_error?: string }>("/api/prompt", { body: { task_id: task.id } });
      if (!editedRef.current) setPrompt(r.prompt);
      setState(r.ai ? "ai" : "base");
      setAiError(r.ai_error ?? null);
    } catch (err) {
      setState("error");
      setAiError(err instanceof Error ? err.message : "Erro");
    }
  }

  useEffect(() => {
    generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id, last?.id]);

  async function copy() {
    const ok = await copyText(prompt, area.current);
    toast(ok ? "Prompt copiado" : "Não foi possível copiar. Selecione o texto e copie manualmente.", ok ? "info" : "error");
    return ok;
  }

  const target = dest.url ? openUrlFor(dest.url, prompt) : null;

  function open() {
    if (!target) return;
    window.open(target.url, "_blank", "noopener,noreferrer");
  }

  async function copyAndOpen() {
    // A abertura precisa acontecer no mesmo toque (Safari bloqueia pop-ups após await).
    const copying = copyText(prompt, area.current);
    open();
    const ok = await copying;
    if (!ok) toast("Conversa aberta, mas o prompt não foi copiado", "error");
  }

  async function openFresh(destination: Destination) {
    // Copia junto: se o serviço ignorar o preenchimento, é só colar.
    const freshUrl = newChatUrl(destination, prompt);
    const copying = copyText(prompt, area.current);
    if (freshUrl) window.open(freshUrl, "_blank", "noopener,noreferrer");
    const ok = await copying;
    if (!freshUrl) toast(ok ? "Prompt longo demais para ir no link: copiado, é só colar" : "Não foi possível copiar o prompt", ok ? "info" : "error");
    else if (!ok) toast("Conversa aberta, mas o prompt não foi copiado", "error");
  }

  async function saveLink(e: React.FormEvent) {
    e.preventDefault();
    const ok = await run(() => api(`/api/data/tasks/${task.id}`, { method: "PATCH", body: { destination: dest.destination, destination_url: link } }), {
      success: "Link salvo na tarefa",
    });
    if (ok) setLink("");
  }

  return (
    <>
      <div className="row" style={{ marginBottom: 8 }}>
        <Link href="/hoje" className="btn btn-text" style={{ paddingLeft: 0 }}><IconBack className="i" /> Hoje</Link>
        {project && <Link href={`/projetos/${project.id}`} className="btn btn-text">{project.name}</Link>}
      </div>

      <header style={{ marginBottom: 14 }}>
        <p className="small" style={{ color: "var(--cinza-petroleo)", fontWeight: 600 }}>Continuar com IA</p>
        <h1 style={{ fontSize: 24, marginTop: 2 }}>{task.title}</h1>
        <p className="small muted" style={{ marginTop: 6 }}>
          {project?.name ?? "Sem projeto"} · {formatDuration(task.duration_min)} · {STATUS_LABEL[task.status]} · prioridade {PRIORITY_LABEL[task.priority].toLowerCase()}
          {task.scheduled_date && ` · ${formatDateShort(task.scheduled_date)}${task.scheduled_start ? ` ${task.scheduled_start}–${endOf(task)}` : ""}`}
          {task.due_date && ` · prazo ${formatDateShort(task.due_date)}`}
        </p>
        <div className="row wrap" style={{ marginTop: 10 }}>
          <TaskActions task={task} />
          <button className="btn btn-text btn-small" onClick={() => setEditing(true)}>Editar</button>
        </div>
      </header>

      <section className="card" aria-label="Ponto de retomada mais recente">
        <div className="row" style={{ marginBottom: 6 }}>
          <span className={`mint-dot ${last ? "" : "off"}`} />
          <span className="label">{last ? `Ponto salvo · ${formatDateShort(last.created_at.slice(0, 10))}` : "Sem ponto salvo"}</span>
          {last && !own && <span className="chip">do projeto</span>}
        </div>
        {last ? (
          <div className="stack small" style={{ gap: 6 }}>
            {last.done_text && <p><span className="muted">Feito: </span>{last.done_text}</p>}
            {last.pending_text && <p><span className="muted">Pendente: </span>{last.pending_text}</p>}
            {last.where_text && <p style={{ fontWeight: 600 }}><span className="muted" style={{ fontWeight: 400 }}>Continuar: </span>{last.where_text}</p>}
          </div>
        ) : (
          <p className="small muted">Quando terminar este bloco, registre o que fez e onde parou. O próximo prompt já sai pronto.</p>
        )}
        <button className="btn btn-dark btn-block" style={{ marginTop: 14 }} onClick={() => setSaving(true)}>
          <IconBookmark className="i" /> Salvar ponto de retomada
        </button>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Destino</h2>
          {!task.destination && !task.destination_url && project && <span className="tiny muted">herdado do projeto</span>}
        </div>
        <div className="card">
          <div className="spread">
            <div className="grow" style={{ minWidth: 0 }}>
              <p style={{ fontWeight: 600 }}>{DESTINATION_LABEL[dest.destination]}</p>
              <p className="tiny muted" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{dest.url ?? "Sem link cadastrado"}</p>
            </div>
          </div>
          {!dest.url && (
            <form onSubmit={saveLink} className="stack" style={{ marginTop: 10 }}>
              <input
                className="input"
                type="url"
                inputMode="url"
                required
                placeholder={dest.destination === "chatgpt" ? "https://chatgpt.com/c/…" : "https://claude.ai/chat/…"}
                value={link}
                onChange={(e) => setLink(e.target.value)}
                aria-label="Link da conversa"
              />
              <button className="btn btn-ghost btn-small">Salvar link nesta tarefa</button>
            </form>
          )}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Prompt</h2>
          <span className="row">
            {state === "loading" && <span className="chip">IA preparando…</span>}
            {state === "ai" && <span className="chip mint">gerado pela IA</span>}
            {(state === "base" || state === "error") && <span className="chip warn">prompt base</span>}
          </span>
        </div>
        {(state === "base" || state === "error") && (
          <p className="notice" style={{ marginBottom: 8 }}>
            {state === "error" ? `Não foi possível falar com o servidor (${aiError}).` : `IA indisponível${aiError ? ` (${aiError})` : ""}.`} Use o prompt base montado com os dados da tarefa.
          </p>
        )}
        <textarea
          ref={area}
          className="textarea prompt"
          value={prompt}
          onChange={(e) => {
            setPrompt(e.target.value);
            setEdited(true);
          }}
          aria-label="Prompt editável"
          aria-busy={state === "loading"}
        />
        <div className="btn-stack" style={{ marginTop: 12 }}>
          <button className="btn btn-primary" onClick={copy}>
            <IconCopy className="i" /> Copiar prompt
          </button>
          <button className="btn btn-dark" onClick={open} disabled={!dest.url}>
            <IconExternal className="i" /> Abrir conversa
          </button>
          <button className="btn btn-ghost" onClick={copyAndOpen} disabled={!dest.url}>
            Copiar e abrir
          </button>
        </div>
        <p className="tiny muted" style={{ marginTop: 10 }}>
          {target?.prefilled ? "A conversa abre com o prompt já preenchido. Revise e envie." : "Na conversa: cole, revise e envie."}
        </p>

        <div className="card" style={{ marginTop: 14 }}>
          <p className="label">Nova conversa com o prompt preenchido</p>
          <p className="tiny muted" style={{ marginTop: 4 }}>
            Abre no app ou site já logado na sua conta. O prompt também é copiado, caso precise colar.
          </p>
          <div className="row wrap" style={{ marginTop: 10 }}>
            <button className="btn btn-dark btn-small" onClick={() => openFresh("chatgpt")}>
              <IconExternal className="i" /> ChatGPT
            </button>
            <button className="btn btn-ghost btn-small" onClick={() => openFresh("claude")}>
              <IconExternal className="i" /> Claude
            </button>
          </div>
        </div>
        <button
          className="btn btn-text btn-small"
          style={{ marginTop: 6 }}
          onClick={() => {
            setEdited(false);
            editedRef.current = false;
            generate();
          }}
          disabled={state === "loading"}
        >
          <IconSparkle className="i" /> Gerar de novo
        </button>
      </section>

      {editing && <TaskSheet data={data} task={task} onClose={() => setEditing(false)} />}
      {saving && <CheckpointSheet data={data} tasks={[task]} initialTaskId={task.id} onClose={() => setSaving(false)} />}
    </>
  );
}
