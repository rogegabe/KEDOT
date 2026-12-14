import "server-only";
import { deliveryChange } from "../domain/progress";
import type { Repo } from "./repo";

/** Entrega ou reabre o projeto conforme o estado atual das entregas dele. */
export async function syncDelivery(repo: Repo, projectId: string, reopened: boolean) {
  const [project, deliverables] = await Promise.all([repo.get("projects", projectId), repo.list("deliverables")]);
  if (!project) return;
  const patch = deliveryChange(project, deliverables, reopened, new Date().toISOString());
  if (patch) await repo.update("projects", projectId, patch);
}