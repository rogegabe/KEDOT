"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { TopBar } from "@/components/AppShell";
import { Empty, Loadable, PageSkeleton, ProgressBar } from "@/components/ui";
import { ProjectSheet } from "@/components/ProjectForm";
import { IconPlus } from "@/components/Icons";
import { isActiveProject, projectProgress } from "@/lib/domain/progress";
import { formatDateShort, localDate } from "@/lib/domain/time";
import type { Project, Snapshot } from "@/lib/types";

type Tab = "active" | "delivered" | "archived";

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
      <Suspense fallback={<PageSkeleton />}>
        <Loadable>{(data) => <ProjectList data={data} onCreate={() => setCreating(true)} />}</Loadable>
      </Suspense>
      {creating && <ProjectSheet onClose={() => setCreating(false)} />}
    </>
  );
}

function ProjectList({ data, onCreate }: { data: Snapshot; onCreate: () => void }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("active");
  // Projeto que acabou de ser entregue: aparece uma última vez em andamento e recolhe para "Entregues".
  const leavingId = useSearchParams().get("entregue");
  const leaving = data.projects.find((p) => p.id === leavingId && p.delivered_at && !p.archived);
  const isLeaving = Boolean(leaving);

  useEffect(() => {
    if (!leavingId) return;
    const t = setTimeout(() => router.replace("/projetos", { scroll: false }), isLeaving ? 1300 : 0);
    return () => clearTimeout(t);
  }, [leavingId, isLeaving, router]);

  if (!data.projects.length) {
    return (
      <Empty title="Nenhum projeto ainda" action={<button className="btn btn-primary" onClick={onCreate}>Criar projeto</button>}>
        Projetos guardam objetivo, entregas, tarefas e o histórico de onde você parou.
      </Empty>
    );
  }

  const lists: Record<Tab, Project[]> = {
    active: data.projects.filter((p) => isActiveProject(p) || p === leaving),
    delivered: data.projects
      .filter((p) => p.delivered_at && !p.archived)
      .sort((a, b) => (a.delivered_at! < b.delivered_at! ? 1 : -1)),
    archived: data.projects.filter((p) => p.archived),
  };
  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "active", label: "Em andamento", count: lists.active.length - (leaving ? 1 : 0) },
    { id: "delivered", label: "Entregues", count: lists.delivered.length },
    ...(lists.archived.length ? [{ id: "archived" as const, label: "Arquivados", count: lists.archived.length }] : []),
  ];
  const current = tab === "archived" && !lists.archived.length ? "active" : tab;
  const list = lists[current];

  return (
    <>
      <div className="tabs" role="tablist" aria-label="Filtrar projetos">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={current === t.id}
            className={`btn btn-small ${current === t.id ? "btn-dark" : "btn-text"} ${leaving && t.id === "delivered" ? "tab-receive" : ""}`}
            onClick={() => setTab(t.id)}
          >
            {t.label} <span className="count">{t.count}</span>
          </button>
        ))}
      </div>
      {list.length === 0 && (
        <p className="card small muted">
          {current === "delivered"
            ? "Nenhum projeto entregue ainda. Ao concluir a última entrega, o projeto vem para cá."
            : "Nenhum projeto em andamento."}
        </p>
      )}
      <div className="project-list">
        {list.map((p) => (
          <div key={p.id} className={`project-slot ${p === leaving && current === "active" ? "leaving" : ""}`}>
            <div><ProjectCard project={p} data={data} /></div>
          </div>
        ))}
      </div>
    </>
  );
}

function ProjectCard({ project: p, data }: { project: Project; data: Snapshot }) {
  const prog = projectProgress(p, data.deliverables);
  const open = data.tasks.filter((t) => t.project_id === p.id && t.status !== "done" && t.status !== "canceled").length;
  return (
    <Link href={`/projetos/${p.id}`} className="card card-link">
      <div className="spread">
        <h3>{p.name}</h3>
        {p.delivered_at ? (
          <span className="chip mint">entregue {formatDateShort(localDate(new Date(p.delivered_at), data.settings.timezone))}</span>
        ) : (
          p.due_date && <span className="chip">até {formatDateShort(p.due_date)}</span>
        )}
      </div>
      {!p.delivered_at && (
        <p className="small" style={{ margin: "6px 0 12px" }}>
          <span className="muted">Próximo passo: </span>
          {p.next_step || "—"}
        </p>
      )}
      {prog.total > 0 && <div style={{ marginTop: p.delivered_at ? 12 : 0 }}><ProgressBar ratio={prog.ratio} label={prog.label} /></div>}
      <div className="spread tiny muted" style={{ marginTop: 8 }}>
        <span>{prog.label}</span>
        <span>{open} {open === 1 ? "tarefa aberta" : "tarefas abertas"}</span>
      </div>
    </Link>
  );
}