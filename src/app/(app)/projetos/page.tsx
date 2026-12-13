"use client";
import Link from "next/link";
import { useState } from "react";
import { TopBar } from "@/components/AppShell";
import { Empty, Loadable, ProgressBar } from "@/components/ui";
import { ProjectSheet } from "@/components/ProjectForm";
import { IconPlus } from "@/components/Icons";
import { projectProgress } from "@/lib/domain/progress";
import { formatDateShort } from "@/lib/domain/time";
import type { Snapshot } from "@/lib/types";

export default function ProjetosPage() {
  const [creating, setCreating] = useState(false);
  return (
    <>
      <TopBar title="Projetos">
        <button className="btn btn-dark btn-small" onClick={() => setCreating(true)}>
          <IconPlus className="i" /> Novo
        </button>
        <Link href="/sincronizar" className="btn btn-ghost btn-small">Sincronizar com o ChatGPT</Link>
      </TopBar>
      <Loadable>{(data) => <ProjectList data={data} onCreate={() => setCreating(true)} />}</Loadable>
      {creating && <ProjectSheet onClose={() => setCreating(false)} />}
    </>
  );
}

function ProjectList({ data, onCreate }: { data: Snapshot; onCreate: () => void }) {
  const [showArchived, setShowArchived] = useState(false);
  const active = data.projects.filter((p) => !p.archived);
  const archived = data.projects.filter((p) => p.archived);
  const list = showArchived ? archived : active;

  if (!data.projects.length) {
    return (
      <Empty title="Nenhum projeto ainda" action={<button className="btn btn-primary" onClick={onCreate}>Criar projeto</button>}>
        Projetos guardam objetivo, entregas, tarefas e o histórico de onde você parou.
      </Empty>
    );
  }

  return (
    <>
      {list.length === 0 && <p className="card small muted">Nenhum projeto {showArchived ? "arquivado" : "ativo"}.</p>}
      {list.map((p) => {
        const prog = projectProgress(p, data.deliverables);
        const open = data.tasks.filter((t) => t.project_id === p.id && t.status !== "done" && t.status !== "canceled").length;
        return (
          <Link key={p.id} href={`/projetos/${p.id}`} className="card card-link">
            <div className="spread">
              <h3>{p.name}</h3>
              {p.due_date && <span className="chip">até {formatDateShort(p.due_date)}</span>}
            </div>
            <p className="small" style={{ margin: "6px 0 12px" }}>
              <span className="muted">Próximo passo: </span>
              {p.next_step || "—"}
            </p>
            {prog.total > 0 && <ProgressBar ratio={prog.ratio} label={prog.label} />}
            <div className="spread tiny muted" style={{ marginTop: 8 }}>
              <span>{prog.label}</span>
              <span>{open} {open === 1 ? "tarefa aberta" : "tarefas abertas"}</span>
            </div>
          </Link>
        );
      })}
      {archived.length > 0 && (
        <button className="btn btn-text" style={{ marginTop: 12 }} onClick={() => setShowArchived(!showArchived)}>
          {showArchived ? "Ver projetos ativos" : `Ver arquivados (${archived.length})`}
        </button>
      )}
    </>
  );
}
