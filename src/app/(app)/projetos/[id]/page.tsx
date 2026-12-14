"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useRef, useState } from "react";
import { Loadable, ProgressBar, Empty } from "@/components/ui";
import { ProjectSheet } from "@/components/ProjectForm";
import { TaskSheet } from "@/components/TaskForm";
import { CheckpointSheet } from "@/components/CheckpointSheet";
import { IconBack, IconBookmark, IconClose, IconExternal, IconPlus } from "@/components/Icons";
import { useStore } from "@/lib/client/store";
import { api } from "@/lib/client/api";
import { isOpen, PRIORITY_LABEL, STATUS_LABEL } from "@/lib/client/selectors";
import { projectProgress } from "@/lib/domain/progress";
import { formatDateShort, formatDuration, localDate } from "@/lib/domain/time";
import type { Project, Snapshot } from "@/lib/types";

export default function ProjetoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <Loadable>
      {(data) => {
        const project = data.projects.find((p) => p.id === id);
        if (!project) {
          return (
            <Empty title="Projeto não encontrado" action={<Link href="/projetos" className="btn btn-ghost">Voltar aos projetos</Link>}>
              Ele pode ter sido removido.
            </Empty>
          );
        }
        return <ProjectDetail data={data} project={project} />;
      }}
    </Loadable>
  );
}

function ProjectDetail({ data, project }: { data: Snapshot; project: Project }) {
  const { run } = useStore();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [newTask, setNewTask] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deliv, setDeliv] = useState("");
  const prog = projectProgress(project, data.deliverables);
  const deliverables = data.deliverables.filter((d) => d.project_id === project.id).sort((a, b) => a.position - b.position);
  const tasks = data.tasks.filter((t) => t.project_id === project.id);
  const openTasks = tasks.filter(isOpen).sort((a, b) => a.priority - b.priority);
  const doneTasks = tasks.filter((t) => !isOpen(t));
  const history = data.checkpoints.filter((c) => c.project_id === project.id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  const resumeTasks = openTasks.length ? openTasks : tasks;

  // Ao virar "entregue" com a tela aberta, a página encolhe e volta para a lista de projetos.
  const wasDelivered = useRef(Boolean(project.delivered_at));
  const isDelivered = Boolean(project.delivered_at);
  useEffect(() => {
    if (!isDelivered) {
      wasDelivered.current = false;
      return;
    }
    if (wasDelivered.current || saving) return;
    setLeaving(true);
    const t = setTimeout(() => router.push(`/projetos?entregue=${project.id}`), 420);
    return () => clearTimeout(t);
  }, [isDelivered, saving, project.id, router]);

  const setDelivered = (delivered: boolean) =>
    run(() => api(`/api/data/projects/${project.id}`, { method: "PATCH", body: { delivered } }), { success: delivered ? "Projeto entregue" : "Projeto reaberto" });

  async function addDeliverable(e: React.FormEvent) {
    e.preventDefault();
    if (!deliv.trim()) return;
    const ok = await run(() => api("/api/data/deliverables", { body: { project_id: project.id, title: deliv, position: deliverables.length } }));
    if (ok) setDeliv("");
  }

  return (
    <div className={leaving ? "page-minimize" : undefined}>
      <div className="row" style={{ marginBottom: 8 }}>
        <Link href="/projetos" className="btn btn-text" style={{ paddingLeft: 0 }}><IconBack className="i" /> Projetos</Link>
      </div>
      <header className="spread" style={{ alignItems: "flex-start", marginBottom: 6 }}>
        <div className="grow">
          <h1>{project.name}</h1>
          {project.delivered_at && (
            <span className="chip mint" style={{ marginTop: 6, marginRight: 6 }}>
              Entregue em {formatDateShort(localDate(new Date(project.delivered_at), data.settings.timezone))}
            </span>
          )}
          {project.archived && <span className="chip" style={{ marginTop: 6 }}>Arquivado</span>}
        </div>
        <button className="btn btn-ghost btn-small" onClick={() => setEditing(true)}>Editar</button>
      </header>
      {project.goal && <p className="muted" style={{ marginBottom: 14 }}>{project.goal}</p>}

      <div className="card">
        <div className="spread" style={{ marginBottom: 8 }}>
          <span style={{ fontWeight: 600 }}>{prog.label}</span>
          {project.due_date && <span className="chip">até {formatDateShort(project.due_date)}</span>}
        </div>
        {prog.total > 0 && <ProgressBar ratio={prog.ratio} label={prog.label} />}
        <div className="grid-2" style={{ marginTop: 12 }}>
          <div><p className="tiny muted">Etapa atual</p><p className="small" style={{ fontWeight: 500 }}>{project.stage || "—"}</p></div>
          <div><p className="tiny muted">Próximo passo</p><p className="small" style={{ fontWeight: 500 }}>{project.next_step || "—"}</p></div>
        </div>
        <button className="btn btn-primary btn-block" style={{ marginTop: 14 }} onClick={() => setSaving(true)}>
          <IconBookmark className="i" /> Salvar ponto de retomada
        </button>
      </div>

      <section className="section">
        <div className="section-head"><h2>Conversas vinculadas</h2></div>
        <div className="card stack">
          {(["chatgpt", "claude"] as const).map((d) => {
            const url = d === "claude" ? project.claude_url : project.chatgpt_url;
            const label = d === "claude" ? "Claude" : "ChatGPT";
            return (
              <div key={d} className="spread">
                <div className="grow" style={{ minWidth: 0 }}>
                  <p style={{ fontWeight: 500 }}>
                    {label} {project.default_destination === d && <span className="chip mint">padrão</span>}
                  </p>
                  <p className="tiny muted" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{url ?? "Sem link"}</p>
                </div>
                {url ? (
                  <a className="btn btn-ghost btn-small" href={url} target="_blank" rel="noopener noreferrer"><IconExternal className="i" /> Abrir</a>
                ) : (
                  <button className="btn btn-ghost btn-small" onClick={() => setEditing(true)}>Adicionar</button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="section">
        <div className="section-head"><h2>Entregas</h2><span className="small muted">{prog.total ? `${prog.done}/${prog.total}` : ""}</span></div>
        <div className="card">
          {deliverables.length === 0 && <p className="small muted">Sem entregas. O progresso usa a etapa atual até você cadastrar a primeira.</p>}
          {deliverables.map((d) => (
            <div key={d.id} className="spread">
              <label className="check grow">
                <input
                  type="checkbox"
                  checked={d.done}
                  onChange={(e) => run(() => api(`/api/data/deliverables/${d.id}`, { method: "PATCH", body: { done: e.target.checked } }), {
                    success: !e.target.checked ? "Entrega reaberta" : !project.delivered_at && deliverables.every((x) => x.done || x.id === d.id) ? "Projeto entregue" : "Entrega concluída",
                  })}
                />
                <span style={d.done ? { color: "var(--cinza-petroleo)", textDecoration: "line-through" } : undefined}>{d.title}</span>
              </label>
              <button className="btn btn-text" aria-label={`Remover ${d.title}`} onClick={() => run(() => api(`/api/data/deliverables/${d.id}`, { method: "DELETE" }))}>
                <IconClose className="i" />
              </button>
            </div>
          ))}
          <form onSubmit={addDeliverable} className="row" style={{ marginTop: 8 }}>
            <input className="input" placeholder="Nova entrega" value={deliv} onChange={(e) => setDeliv(e.target.value)} />
            <button className="icon-btn" aria-label="Adicionar entrega" style={{ height: 48, width: 48 }}><IconPlus /></button>
          </form>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Tarefas</h2>
          <button className="btn btn-text btn-small" onClick={() => setNewTask(true)}><IconPlus className="i" /> Nova</button>
        </div>
        <div className="card" style={{ padding: "4px 16px" }}>
          {tasks.length === 0 && <p className="small muted" style={{ padding: "12px 0" }}>Nenhuma tarefa.</p>}
          <ul className="list">
            {[...openTasks, ...doneTasks].map((t) => (
              <li key={t.id}>
                <Link href={`/tarefa/${t.id}`} className="item">
                  <span className={`mint-dot ${t.status === "done" ? "" : "off"}`} />
                  <span className="grow">
                    <span className="title" style={{ display: "block", ...(isOpen(t) ? {} : { color: "var(--cinza-petroleo)" }) }}>{t.title}</span>
                    <span className="meta">
                      {STATUS_LABEL[t.status]} · {PRIORITY_LABEL[t.priority]} · {formatDuration(t.duration_min)}
                      {t.due_date ? ` · prazo ${formatDateShort(t.due_date)}` : ""}
                      {t.depends_on.length ? ` · depende de ${t.depends_on.length}` : ""}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section">
        <div className="section-head"><h2>Histórico</h2></div>
        {history.length === 0 ? (
          <p className="card small muted">Nenhum ponto salvo ainda.</p>
        ) : (
          <div className="card">
            <ul className="timeline">
              {history.map((c) => {
                const t = data.tasks.find((x) => x.id === c.task_id);
                return (
                  <li key={c.id} style={{ gridTemplateColumns: "52px 14px 1fr" }}>
                    <span className="t">{formatDateShort(c.created_at.slice(0, 10))}</span>
                    <span className="mark done" />
                    <div className="body">
                      <p className="small" style={{ fontWeight: 500 }}>{c.summary || c.done_text}</p>
                      {t && <p className="tiny muted">{t.title}</p>}
                      {c.where_text && <p className="tiny muted">Continuar: {c.where_text}</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      <section className="section">
        {!project.archived && (
          <button className={`btn btn-block ${project.delivered_at ? "btn-ghost" : "btn-dark"}`} style={{ marginBottom: 8 }} onClick={() => setDelivered(!project.delivered_at)}>
            {project.delivered_at ? "Reabrir projeto" : "Marcar como entregue"}
          </button>
        )}
        <button
          className="btn btn-text"
          onClick={() => run(() => api(`/api/data/projects/${project.id}`, { method: "PATCH", body: { archived: !project.archived } }), { success: project.archived ? "Projeto reativado" : "Projeto arquivado" })}
        >
          {project.archived ? "Reativar projeto" : "Arquivar projeto"}
        </button>
      </section>

      {editing && <ProjectSheet project={project} onClose={() => setEditing(false)} />}
      {newTask && <TaskSheet data={data} initial={{ project_id: project.id }} onClose={() => setNewTask(false)} />}
      {saving && <CheckpointSheet data={data} tasks={resumeTasks} onClose={() => setSaving(false)} />}
    </div>
  );
}
