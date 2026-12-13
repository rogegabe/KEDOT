import * as z from "zod/v4";
import { route, readJson } from "@/lib/server/http";
import { getRepo } from "@/lib/server/repo";
import { HttpError } from "@/lib/server/auth";
import { taskSchema } from "@/lib/server/schemas";
import { ownsReferences } from "@/lib/server/editable";

const body = z.object({
  item_id: z.string().uuid().nullable(),
  task: taskSchema.pick({ title: true, description: true, project_id: true, duration_min: true, priority: true, due_date: true }),
});

/** Converte uma ideia revisada em tarefa. A ideia original fica registrada como convertida. */
export const POST = route(async (req) => {
  const { item_id, task } = body.parse(await readJson(req));
  const repo = await getRepo();
  await ownsReferences(repo, task);
  if (item_id && !(await repo.get("inbox_items", item_id))) throw new HttpError(404, "Ideia não encontrada");
  const created = await repo.insert("tasks", { ...task, status: "todo" });
  if (item_id) await repo.update("inbox_items", item_id, { status: "converted", task_id: created.id });
  return { task: created };
});
