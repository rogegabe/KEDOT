import type { Deliverable, Project } from "../types";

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
