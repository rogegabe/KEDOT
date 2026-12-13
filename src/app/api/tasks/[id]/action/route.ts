import * as z from "zod/v4";
import { route, readJson } from "@/lib/server/http";
import { getRepo } from "@/lib/server/repo";
import { HttpError } from "@/lib/server/auth";
import type { Task } from "@/lib/types";

type Ctx = { params: Promise<{ id: string }> };

const body = z.object({ action: z.enum(["start", "pause", "complete", "reopen", "cancel"]) });

/** Iniciar, pausar, concluir, reabrir ou cancelar uma tarefa, contabilizando o tempo trabalhado. */
export const POST = route<Ctx>(async (req, { params }) => {
  const { id } = await params;
  const { action } = body.parse(await readJson(req));
  const repo = await getRepo();
  const task = await repo.get("tasks", id);
  if (!task) throw new HttpError(404, "Tarefa não encontrada");

  const now = new Date();
  const elapsed = task.started_at ? Math.max(0, Math.round((now.getTime() - Date.parse(task.started_at)) / 60000)) : 0;
  let patch: Partial<Task>;
  switch (action) {
    case "start":
      if (task.status === "doing") return task;
      // Só um bloco em andamento por vez: os outros são pausados.
      for (const other of await repo.list("tasks")) {
        if (other.status === "doing" && other.id !== id) {
          const mins = other.started_at ? Math.max(0, Math.round((now.getTime() - Date.parse(other.started_at)) / 60000)) : 0;
          await repo.update("tasks", other.id, { status: "paused", started_at: null, worked_min: other.worked_min + mins });
        }
      }
      patch = { status: "doing", started_at: now.toISOString() };
      break;
    case "pause":
      patch = { status: "paused", started_at: null, worked_min: task.worked_min + elapsed };
      break;
    case "complete":
      patch = { status: "done", started_at: null, worked_min: task.worked_min + elapsed, completed_at: now.toISOString(), is_focus: false };
      break;
    case "reopen":
      patch = { status: "todo", completed_at: null };
      break;
    case "cancel":
      patch = { status: "canceled", started_at: null, worked_min: task.worked_min + elapsed, is_focus: false };
      break;
  }
  // Os lembretes são calculados a partir do estado atual: concluir ou cancelar já os remove.
  return repo.update("tasks", id, patch);
});
