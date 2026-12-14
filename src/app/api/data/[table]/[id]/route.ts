import { route, readJson } from "@/lib/server/http";
import { getRepo } from "@/lib/server/repo";
import { HttpError } from "@/lib/server/auth";
import { editable, ownsReferences } from "@/lib/server/editable";
import { syncDelivery } from "@/lib/server/delivery";
import { NextResponse } from "next/server";
import { validateBlocks } from "@/lib/domain/planner";
import { commitmentsOn } from "@/lib/domain/routines";
import { fromMin, toMin } from "@/lib/domain/time";
import type { Deliverable, Task } from "@/lib/types";

type Ctx = { params: Promise<{ table: string; id: string }> };

/** Atualiza campos de um item do próprio usuário. */
export const PATCH = route<Ctx>(async (req, { params }) => {
  const { table, id } = await params;
  const spec = editable(table);
  const repo = await getRepo();
  const current = await repo.get(spec.table, id);
  if (!current) throw new HttpError(404, "Item não encontrado");
  const patch = spec.update.parse(await readJson(req)) as Record<string, unknown>;
  await ownsReferences(repo, patch);

  if (spec.table === "projects" && "delivered" in patch) {
    patch.delivered_at = patch.delivered ? new Date().toISOString() : null;
    delete patch.delivered;
  }
  if (spec.table === "deliverables" && "done" in patch) {
    patch.done_at = patch.done ? new Date().toISOString() : null;
  }
  if (spec.table === "tasks") {
    const task = current as { id: string; status: string };
    if (Array.isArray(patch.depends_on) && (patch.depends_on as string[]).includes(task.id)) {
      throw new HttpError(400, "Uma tarefa não pode depender dela mesma");
    }
    if (patch.status === "done" && task.status !== "done") patch.completed_at = new Date().toISOString();
    if (patch.status && patch.status !== "done") patch.completed_at = null;

    // Reagendamento: valida no servidor contra compromissos e outros blocos do mesmo dia.
    if ("scheduled_date" in patch || "scheduled_start" in patch || "duration_min" in patch) {
      const merged = { ...(current as Task), ...patch } as Task;
      if (merged.scheduled_date && merged.scheduled_start) {
        const [tasks, allEvents, routines] = await Promise.all([repo.list("tasks"), repo.list("events"), repo.list("routines")]);
        const events = commitmentsOn(merged.scheduled_date, allEvents, routines);
        const sameDay = tasks
          .map((t) => (t.id === merged.id ? merged : t))
          .filter((t) => t.scheduled_date === merged.scheduled_date && t.scheduled_start && t.status !== "done" && t.status !== "canceled");
        const blocks = sameDay.map((t) => ({ task_id: t.id, start: t.scheduled_start!, end: fromMin(toMin(t.scheduled_start!) + t.duration_min) }));
        const issues = validateBlocks(blocks, {
          date: merged.scheduled_date,
          windowStart: "00:00",
          windowEnd: "23:59",
          events,
          tasks: tasks.map((t) => (t.id === merged.id ? merged : t)),
        }).filter((i) => i.severity === "error" && (i.task_id === merged.id || i.message.includes(`“${merged.title}”`)));
        if (toMin(merged.scheduled_start) + merged.duration_min > 24 * 60) {
          issues.push({ task_id: merged.id, message: "O bloco passa da meia-noite", severity: "error" });
        }
        if (issues.length) return NextResponse.json({ error: issues[0].message, issues }, { status: 422 });
      }
    }
  }
  const updated = await repo.update(spec.table, id, patch);
  if (spec.table === "deliverables" && "done" in patch) {
    await syncDelivery(repo, (updated as Deliverable).project_id, !patch.done);
  }
  return updated;
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const { table, id } = await params;
  const spec = editable(table);
  const repo = await getRepo();
  await repo.remove(spec.table, id);
  return { ok: true };
});
