import type { Deliverable, Project } from "../types";

/** Em andamento: nem entregue, nem arquivado. */
export const isActiveProject = (p: Pick<Project, "archived" | "delivered_at">) => !p.archived && !p.delivered_at;

/**
 * Mudança de estado do projeto depois de mexer nas entregas: concluir a última entrega o projeto;
 * reabrir ou criar uma pendente (`reopened`) traz o projeto de volta. `null` = nada muda.
 */
export function deliveryChange(
  project: Pick<Project, "id" | "delivered_at">,
  deliverables: Pick<Deliverable, "project_id" | "done">[],
  reopened: boolean,
  now: string,
): Pick<Project, "delivered_at"> | null {
  const mine = deliverables.filter((d) => d.project_id === project.id);
  const allDone = mine.length > 0 && mine.every((d) => d.done);
  if (allDone && !project.delivered_at) return { delivered_at: now };
  if (!allDone && reopened && project.delivered_at) return { delivered_at: null };
  return null;
}

export interface ProjectProgress {
  done: number;
  total: number;
  ratio: number;
  /** "2 de 5 entregas concluídas" ou, sem entregas, a etapa atual. */
  label: string;
}

export function projectProgress(project: Pick<Project, "id" | "stage">, deliverables: Deliverable[]): ProjectProgress {
  const mine = deliverables.filter((d) => d.project_id === project.id);
  const done = mine.filter((d) => d.done).length;
  const total = mine.length;
  if (!total) {
    return { done: 0, total: 0, ratio: 0, label: project.stage ? `Etapa: ${project.stage}` : "Sem entregas cadastradas" };
  }
  return {
    done,
    total,
    ratio: done / total,
    label: `${done} de ${total} ${total === 1 ? "entrega concluída" : "entregas concluídas"}`,
  };
}
