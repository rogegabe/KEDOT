import * as z from "zod/v4";
import { NextResponse } from "next/server";
import { route, readJson } from "@/lib/server/http";
import { getRepo } from "@/lib/server/repo";
import { HttpError } from "@/lib/server/auth";
import { planBlockSchema, unscheduledSchema } from "@/lib/server/schemas";
import { validateBlocks } from "@/lib/domain/planner";
import { commitmentsOn } from "@/lib/domain/routines";
import type { Repo } from "@/lib/server/repo";
import type { Plan } from "@/lib/types";

type Ctx = { params: Promise<{ id: string }> };

const editBody = z.object({
  blocks: z.array(planBlockSchema).max(40).optional(),
  focus: z.array(z.string().uuid()).max(3).optional(),
  unscheduled: z.array(unscheduledSchema).max(60).optional(),
});

async function loadDraft(repo: Repo, id: string): Promise<Plan> {
  const plan = await repo.get("plans", id);
  if (!plan) throw new HttpError(404, "Plano não encontrado");
  return plan;
}

async function check(repo: Repo, plan: Plan) {
  const [tasks, events, routines] = await Promise.all([repo.list("tasks"), repo.list("events"), repo.list("routines")]);
  const issues = validateBlocks(plan.blocks, {
    date: plan.date, windowStart: plan.window_start, windowEnd: plan.window_end, events: commitmentsOn(plan.date, events, routines), tasks,
  });
  const inBoth = plan.blocks.filter((b) => plan.unscheduled.some((u) => u.task_id === b.task_id));
  for (const b of inBoth) issues.push({ task_id: b.task_id, message: "Tarefa está no plano e também reagendada", severity: "error" });
  return { issues, tasks };
}

/** Edita o rascunho (horários, prioridades, reagendamentos). Só salva se não houver conflitos. */
export const PATCH = route<Ctx>(async (req, { params }) => {
  const { id } = await params;
  const repo = await getRepo();
  const plan = await loadDraft(repo, id);
  if (plan.status !== "draft") throw new HttpError(409, "Este plano já foi aprovado. Gere um novo rascunho para mudar.");
  const edit = editBody.parse(await readJson(req));
  const next: Plan = { ...plan, ...edit };
  next.focus = next.focus.filter((f) => next.blocks.some((b) => b.task_id === f));
  const { issues } = await check(repo, next);
  if (issues.some((i) => i.severity === "error")) {
    return NextResponse.json({ error: "O plano tem conflitos", issues }, { status: 422 });
  }
  const saved = await repo.update("plans", id, { blocks: next.blocks, focus: next.focus, unscheduled: next.unscheduled });
  return { plan: saved, issues };
});

/** Descarta o rascunho. */
export const DELETE = route<Ctx>(async (_req, { params }) => {
  const { id } = await params;
  const repo = await getRepo();
  const plan = await loadDraft(repo, id);
  await repo.update("plans", plan.id, { status: "discarded" });
  return { ok: true };
});

/** Aprova: aplica horários, prioridades e reagendamentos às tarefas (os lembretes seguem automaticamente). */
export const POST = route<Ctx>(async (_req, { params }) => {
  const { id } = await params;
  const repo = await getRepo();
  const plan = await loadDraft(repo, id);
  if (plan.status !== "draft") throw new HttpError(409, "Este plano já foi aprovado");
  const { issues, tasks } = await check(repo, plan);
  if (issues.some((i) => i.severity === "error")) {
    return NextResponse.json({ error: "Resolva os conflitos antes de aprovar", issues }, { status: 422 });
  }
  const inPlan = new Set(plan.blocks.map((b) => b.task_id));
  for (const t of tasks) {
    const block = plan.blocks.find((b) => b.task_id === t.id);
    if (block) {
      await repo.update("tasks", t.id, { scheduled_date: plan.date, scheduled_start: block.start, is_focus: plan.focus.includes(t.id) });
      continue;
    }
    const moved = plan.unscheduled.find((u) => u.task_id === t.id);
    if (moved) {
      await repo.update("tasks", t.id, { scheduled_date: moved.suggested_date, scheduled_start: null, is_focus: false });
    } else if (t.scheduled_date === plan.date && !inPlan.has(t.id) && (t.is_focus || t.scheduled_start)) {
      await repo.update("tasks", t.id, { is_focus: false, scheduled_start: null });
    }
  }
  for (const p of await repo.list("plans")) {
    if (p.date === plan.date && p.status === "approved" && p.id !== plan.id) await repo.update("plans", p.id, { status: "discarded" });
  }
  return { plan: await repo.update("plans", plan.id, { status: "approved" }) };
});
