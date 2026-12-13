import * as z from "zod/v4";
import { route, readJson } from "@/lib/server/http";
import { getRepo } from "@/lib/server/repo";
import { HttpError } from "@/lib/server/auth";
import { date, time } from "@/lib/server/schemas";
import { AiUnavailableError, aiRankDay } from "@/lib/server/ai";
import { buildPlan, planCandidates } from "@/lib/domain/planner";
import { localDate, localTime, toMin } from "@/lib/domain/time";
import { commitmentsOn } from "@/lib/domain/routines";

const body = z.object({ date, window_start: time, window_end: time });

/**
 * Gera um rascunho do plano do dia. A IA sugere a ordem e as prioridades; o servidor
 * encaixa os blocos (sem sobreposições, respeitando compromissos e dependências).
 */
export const POST = route(async (req) => {
  const input = body.parse(await readJson(req));
  if (toMin(input.window_end) <= toMin(input.window_start)) throw new HttpError(400, "O fim precisa ser depois do início");
  const repo = await getRepo();
  const [settings, tasks, allEvents, routines, projects, plans] = await Promise.all([
    repo.getSettings(),
    repo.list("tasks"),
    repo.list("events"),
    repo.list("routines"),
    repo.list("projects"),
    repo.list("plans"),
  ]);
  const events = commitmentsOn(input.date, allEvents, routines);

  const today = localDate(new Date(), settings.timezone);
  if (input.date < today) throw new HttpError(400, "Não é possível planejar um dia que já passou");
  const nowMin = input.date === today ? toMin(localTime(new Date(), settings.timezone)) : undefined;
  const candidates = planCandidates(tasks, input.date);
  if (!candidates.length) throw new HttpError(422, "Não há tarefas abertas para planejar. Crie uma tarefa ou capture uma ideia.");

  let ranking: string[] | undefined;
  let focus: string[] | undefined;
  let rationale = "Ordem por prazo, prioridade e duração.";
  let aiError: string | null = null;
  try {
    const projectName = new Map(projects.map((p) => [p.id, p.name]));
    const r = await aiRankDay({
      data: input.date,
      tempo_disponivel: `${input.window_start}–${input.window_end}`,
      agora: nowMin !== undefined ? localTime(new Date(), settings.timezone) : null,
      compromissos_fixos: events.map((e) => ({ titulo: e.title, inicio: e.start_time, fim: e.end_time })),
      tarefas: candidates.map((t) => ({
        id: t.id,
        titulo: t.title,
        projeto: t.project_id ? projectName.get(t.project_id) ?? null : null,
        prioridade: t.priority,
        duracao_min: t.duration_min,
        prazo: t.due_date,
        depende_de: t.depends_on,
        status: t.status,
        marcada_como_foco: t.is_focus,
      })),
    });
    ranking = r.ranking;
    focus = r.focus;
    rationale = r.rationale;
  } catch (err) {
    if (!(err instanceof AiUnavailableError)) throw err;
    aiError = err.message;
  }

  const result = buildPlan({ date: input.date, windowStart: input.window_start, windowEnd: input.window_end, events, tasks, ranking, nowMin });
  if (focus) {
    const placed = new Set(result.blocks.map((b) => b.task_id));
    const aiFocus = focus.filter((id) => placed.has(id));
    if (aiFocus.length) result.focus = aiFocus.slice(0, 3);
  }

  // Um rascunho por dia: o novo substitui o anterior.
  for (const p of plans) if (p.date === input.date && p.status === "draft") await repo.remove("plans", p.id);
  const plan = await repo.insert("plans", {
    date: input.date,
    status: "draft",
    window_start: input.window_start,
    window_end: input.window_end,
    blocks: result.blocks,
    focus: result.focus,
    unscheduled: result.unscheduled,
    rationale,
    ai_generated: !aiError,
  });
  return { plan, ai_error: aiError };
});
