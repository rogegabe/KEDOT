import type { Checkpoint, Project, Snapshot, Task } from "../types";
import { fromMin, toMin } from "../domain/time";
import { latestCheckpoint } from "../domain/prompts";

export const isOpen = (t: Task) => t.status !== "done" && t.status !== "canceled";
export const endOf = (t: Task) => (t.scheduled_start ? fromMin(toMin(t.scheduled_start) + t.duration_min) : null);

export function projectOf(data: Snapshot, t: Pick<Task, "project_id">): Project | null {
  return t.project_id ? data.projects.find((p) => p.id === t.project_id) ?? null : null;
}

export function checkpointFor(data: Snapshot, t: Task): Checkpoint | null {
  return latestCheckpoint(data.checkpoints, t.id, t.project_id);
}

/** Ponto salvo da própria tarefa (sem cair no do projeto). */
export function ownCheckpoint(data: Snapshot, t: Task): Checkpoint | null {
  return [...data.checkpoints].filter((c) => c.task_id === t.id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0] ?? null;
}

export function todayTasks(data: Snapshot, today: string): Task[] {
  return data.tasks
    .filter((t) => t.scheduled_date === today && t.status !== "canceled")
    .sort((a, b) => (a.scheduled_start ?? "99:99").localeCompare(b.scheduled_start ?? "99:99"));
}

/** Próximo bloco de trabalho: o que está em andamento, ou o próximo que ainda não terminou. */
export function nextBlock(data: Snapshot, today: string, nowMin: number): Task | null {
  const list = todayTasks(data, today).filter(isOpen);
  return (
    list.find((t) => t.status === "doing") ??
    list.find((t) => t.scheduled_start && toMin(t.scheduled_start) + t.duration_min > nowMin) ??
    list.find((t) => t.is_focus) ??
    list.find((t) => t.status === "paused") ??
    null
  );
}

export function focusTasks(data: Snapshot, today: string): Task[] {
  return todayTasks(data, today).filter((t) => t.is_focus && isOpen(t)).slice(0, 3);
}

export function dayTotals(data: Snapshot, today: string) {
  const list = todayTasks(data, today);
  const done = list.filter((t) => t.status === "done");
  const open = list.filter(isOpen);
  return {
    doneCount: done.length,
    doneMin: done.reduce((s, t) => s + (t.worked_min || t.duration_min), 0),
    plannedMin: open.reduce((s, t) => s + t.duration_min, 0),
    openCount: open.length,
  };
}

export const PRIORITY_LABEL: Record<number, string> = { 1: "Alta", 2: "Média", 3: "Baixa" };
export const STATUS_LABEL: Record<Task["status"], string> = {
  todo: "A fazer",
  doing: "Em andamento",
  paused: "Pausada",
  done: "Concluída",
  canceled: "Cancelada",
};
