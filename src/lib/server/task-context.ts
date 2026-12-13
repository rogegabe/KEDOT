import "server-only";
import { HttpError } from "./auth";
import type { Repo } from "./repo";
import type { PromptContext } from "../domain/prompts";

export async function loadTaskContext(repo: Repo, taskId: string): Promise<PromptContext> {
  const task = await repo.get("tasks", taskId);
  if (!task) throw new HttpError(404, "Tarefa não encontrada");
  const [project, deliverables, checkpoints] = await Promise.all([
    task.project_id ? repo.get("projects", task.project_id) : Promise.resolve(null),
    repo.list("deliverables"),
    repo.list("checkpoints"),
  ]);
  return {
    task,
    project,
    deliverables: deliverables.filter((d) => d.project_id === task.project_id),
    checkpoints: checkpoints
      .filter((c) => c.task_id === task.id || (task.project_id && c.project_id === task.project_id))
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
  };
}
