"use client";
import { useState } from "react";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import { isOpen } from "@/lib/client/selectors";
import { isActiveProject } from "@/lib/domain/progress";
import type { Snapshot, Task } from "@/lib/types";
import { Sheet } from "./ui";

type Draft = Pick<
  Task,
  "title" | "description" | "project_id" | "priority" | "duration_min" | "due_date" | "scheduled_date" | "scheduled_start" | "remind" | "destination" | "destination_url" | "depends_on"
>;

const EMPTY: Draft = {
  title: "", description: "", project_id: null, priority: 2, duration_min: 45, due_date: null, scheduled_date: null,
  scheduled_start: null, remind: false, destination: null, destination_url: null, depends_on: [],
};

export function TaskSheet({ data, task, initial, onClose }: { data: Snapshot; task?: Task; initial?: Partial<Draft>; onClose: () => void }) {
  const { run } = useStore();
  const [f, setF] = useState<Draft>(() => ({ ...EMPTY, ...(task ?? {}), ...(initial ?? {}) }));
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setF((x) => ({ ...x, [k]: v }));
  const projects = data.projects.filter((p) => isActiveProject(p) || p.id === f.project_id);
  const deps = data.tasks.filter((t) => t.id !== task?.id && (isOpen(t) || f.depends_on.includes(t.id)) && (!f.project_id || t.project_id === f.project_id));
  const project = projects.find((p) => p.id === f.project_id);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body = {
      ...f,
      destination_url: f.destination_url || "",
      scheduled_start: f.scheduled_date ? f.scheduled_start || null : null,
    };
    const ok = await run(
      () => (task ? api(`/api/data/tasks/${task.id}`, { method: "PATCH", body }) : api("/api/data/tasks", { body })),
      { success: task ? "Tarefa atualizada" : "Tarefa criada" },
    );
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Sheet title={task ? "Editar tarefa" : "Nova tarefa"} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <label className="field"><span>Título</span>
          <input className="input" required value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="Ex.: Preparar a aula sobre falso rompimento" />
        </label>
        <label className="field"><span>Descrição</span>
          <textarea className="textarea" value={f.description} onChange={(e) => set("description", e.target.value)} placeholder="Contexto, critério de conclusão…" />
        </label>
        <label className="field"><span>Projeto</span>
          <select className="select" value={f.project_id ?? ""} onChange={(e) => setF((x) => ({ ...x, project_id: e.target.value || null, depends_on: [] }))}>
            <option value="">Sem projeto</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <div className="grid-2">
          <label className="field"><span>Prioridade</span>
            <select className="select" value={f.priority} onChange={(e) => set("priority", Number(e.target.value) as 1 | 2 | 3)}>
              <option value={1}>Alta</option><option value={2}>Média</option><option value={3}>Baixa</option>
            </select>
          </label>
          <label className="field"><span>Duração (min)</span>
            <input className="input" type="number" inputMode="numeric" min={5} max={600} step={5} value={f.duration_min} onChange={(e) => set("duration_min", Number(e.target.value))} />
          </label>
        </div>
        <label className="field"><span>Prazo (opcional)</span>
          <input className="input" type="date" value={f.due_date ?? ""} onChange={(e) => set("due_date", e.target.value || null)} />
        </label>
        <div className="grid-2">
          <label className="field"><span>Agendar para</span>
            <input className="input" type="date" value={f.scheduled_date ?? ""} onChange={(e) => set("scheduled_date", e.target.value || null)} />
          </label>
          <label className="field"><span>Horário</span>
            <input className="input" type="time" value={f.scheduled_start ?? ""} disabled={!f.scheduled_date} onChange={(e) => set("scheduled_start", e.target.value || null)} />
          </label>
        </div>
        <label className="switch"><span>Avisar no início do bloco</span>
          <input type="checkbox" checked={f.remind} onChange={(e) => set("remind", e.target.checked)} />
        </label>

        <fieldset className="card" style={{ padding: 12, border: "1px solid var(--cor-borda)" }}>
          <legend className="label" style={{ padding: "0 4px" }}>Destino de “Continuar com IA”</legend>
          <select className="select" value={f.destination ?? ""} onChange={(e) => set("destination", (e.target.value || null) as Draft["destination"])}>
            <option value="">Herdar do projeto{project ? ` (${project.default_destination === "claude" ? "Claude" : "ChatGPT"})` : ""}</option>
            <option value="chatgpt">ChatGPT</option>
            <option value="claude">Claude</option>
          </select>
          <label className="field" style={{ marginTop: 8 }}><span className="tiny">Link próprio da conversa (opcional)</span>
            <input className="input" type="url" inputMode="url" placeholder="https://chatgpt.com/c/…" value={f.destination_url ?? ""} onChange={(e) => set("destination_url", e.target.value || null)} />
          </label>
        </fieldset>

        {deps.length > 0 && (
          <fieldset className="card" style={{ padding: 12, border: "1px solid var(--cor-borda)" }}>
            <legend className="label" style={{ padding: "0 4px" }}>Depende de</legend>
            {deps.map((t) => (
              <label key={t.id} className="check">
                <input
                  type="checkbox"
                  checked={f.depends_on.includes(t.id)}
                  onChange={(e) => set("depends_on", e.target.checked ? [...f.depends_on, t.id] : f.depends_on.filter((x) => x !== t.id))}
                />
                <span className="small">{t.title}</span>
              </label>
            ))}
          </fieldset>
        )}

        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Salvando…" : task ? "Salvar alterações" : "Criar tarefa"}</button>
        {task && task.status !== "canceled" && (
          <button
            type="button"
            className="btn btn-danger btn-block"
            onClick={async () => {
              const ok = await run(() => api(`/api/tasks/${task.id}/action`, { body: { action: "cancel" } }), { success: "Tarefa cancelada. Lembretes removidos." });
              if (ok) onClose();
            }}
          >
            Cancelar tarefa
          </button>
        )}
      </form>
    </Sheet>
  );
}
