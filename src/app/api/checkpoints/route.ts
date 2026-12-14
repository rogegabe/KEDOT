import * as z from "zod/v4";
import { route, readJson } from "@/lib/server/http";
import { getRepo } from "@/lib/server/repo";
import { HttpError } from "@/lib/server/auth";
import { syncDelivery } from "@/lib/server/delivery";

const body = z.object({
  task_id: z.string().uuid(),
  raw_text: z.string().max(8000),
  done_text: z.string().max(4000),
  pending_text: z.string().max(4000),
  where_text: z.string().max(4000),
  summary: z.string().max(1000),
  next_prompt: z.string().max(12000),
  ai_generated: z.boolean(),
  project_update: z.object({ stage: z.string().max(200), next_step: z.string().max(500) }).nullable(),
  completed_deliverable_ids: z.array(z.string().uuid()).max(50),
});

/** Aplica um ponto de retomada revisado: registra o histórico e atualiza o projeto e as entregas. */
export const POST = route(async (req) => {
  const input = body.parse(await readJson(req));
  if (!input.raw_text.trim() && !input.done_text.trim() && !input.where_text.trim()) {
    throw new HttpError(400, "Conte o que foi feito ou onde você parou");
  }
  const repo = await getRepo();
  const task = await repo.get("tasks", input.task_id);
  if (!task) throw new HttpError(404, "Tarefa não encontrada");

  const checkpoint = await repo.insert("checkpoints", {
    task_id: task.id,
    project_id: task.project_id,
    raw_text: input.raw_text,
    done_text: input.done_text,
    pending_text: input.pending_text,
    where_text: input.where_text,
    summary: input.summary,
    next_prompt: input.next_prompt,
    ai_generated: input.ai_generated,
  });

  if (task.project_id) {
    if (input.project_update) await repo.update("projects", task.project_id, input.project_update);
    for (const id of input.completed_deliverable_ids) {
      const d = await repo.get("deliverables", id);
      if (d && d.project_id === task.project_id && !d.done) {
        await repo.update("deliverables", id, { done: true, done_at: new Date().toISOString() });
      }
    }
    if (input.completed_deliverable_ids.length) await syncDelivery(repo, task.project_id, false);
  }
  return { checkpoint };
});
