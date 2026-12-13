"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import type { Project } from "@/lib/types";
import { Sheet } from "./ui";

type Draft = Pick<Project, "name" | "goal" | "due_date" | "stage" | "next_step" | "chatgpt_url" | "claude_url" | "default_destination">;

export function ProjectSheet({ project, onClose }: { project?: Project; onClose: () => void }) {
  const { run } = useStore();
  const router = useRouter();
  const [f, setF] = useState<Draft>({
    name: project?.name ?? "",
    goal: project?.goal ?? "",
    due_date: project?.due_date ?? null,
    stage: project?.stage ?? "",
    next_step: project?.next_step ?? "",
    chatgpt_url: project?.chatgpt_url ?? null,
    claude_url: project?.claude_url ?? null,
    default_destination: project?.default_destination ?? "chatgpt",
  });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setF((x) => ({ ...x, [k]: v }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body = { ...f, chatgpt_url: f.chatgpt_url ?? "", claude_url: f.claude_url ?? "" };
    const saved = await run(
      () => (project ? api<Project>(`/api/data/projects/${project.id}`, { method: "PATCH", body }) : api<Project>("/api/data/projects", { body })),
      { success: project ? "Projeto atualizado" : "Projeto criado" },
    );
    setBusy(false);
    if (saved) {
      onClose();
      if (!project) router.push(`/projetos/${saved.id}`);
    }
  }

  return (
    <Sheet title={project ? "Editar projeto" : "Novo projeto"} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <label className="field"><span>Nome</span>
          <input className="input" required value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Ex.: WELL WIN" />
        </label>
        <label className="field"><span>Objetivo</span>
          <textarea className="textarea" value={f.goal} onChange={(e) => set("goal", e.target.value)} placeholder="O que significa concluir este projeto?" />
        </label>
        <div className="grid-2">
          <label className="field"><span>Etapa atual</span>
            <input className="input" value={f.stage} onChange={(e) => set("stage", e.target.value)} placeholder="Ex.: Produção" />
          </label>
          <label className="field"><span>Prazo (opcional)</span>
            <input className="input" type="date" value={f.due_date ?? ""} onChange={(e) => set("due_date", e.target.value || null)} />
          </label>
        </div>
        <label className="field"><span>Próximo passo</span>
          <input className="input" value={f.next_step} onChange={(e) => set("next_step", e.target.value)} />
        </label>
        <label className="field"><span>Link no ChatGPT (conversa ou projeto)</span>
          <input className="input" type="url" inputMode="url" placeholder="https://chatgpt.com/…" value={f.chatgpt_url ?? ""} onChange={(e) => set("chatgpt_url", e.target.value || null)} />
        </label>
        <label className="field"><span>Link no Claude (conversa ou projeto)</span>
          <input className="input" type="url" inputMode="url" placeholder="https://claude.ai/…" value={f.claude_url ?? ""} onChange={(e) => set("claude_url", e.target.value || null)} />
        </label>
        <label className="field"><span>Destino padrão das tarefas</span>
          <select className="select" value={f.default_destination} onChange={(e) => set("default_destination", e.target.value as Draft["default_destination"])}>
            <option value="chatgpt">ChatGPT</option>
            <option value="claude">Claude</option>
          </select>
        </label>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Salvando…" : project ? "Salvar alterações" : "Criar projeto"}</button>
      </form>
    </Sheet>
  );
}
