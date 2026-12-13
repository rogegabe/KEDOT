import * as z from "zod/v4";
import { route, readJson } from "@/lib/server/http";
import { getRepo } from "@/lib/server/repo";
import { AiUnavailableError, aiContinuePrompt } from "@/lib/server/ai";
import { loadTaskContext } from "@/lib/server/task-context";
import { buildBasePrompt, latestCheckpoint } from "@/lib/domain/prompts";

const body = z.object({ task_id: z.string().uuid() });

/** Gera o prompt de "Continuar com IA". Sem IA disponível, devolve o prompt base. */
export const POST = route(async (req) => {
  const { task_id } = body.parse(await readJson(req));
  const repo = await getRepo();
  const ctx = await loadTaskContext(repo, task_id);
  const base = buildBasePrompt(ctx);
  const last = latestCheckpoint(ctx.checkpoints, ctx.task.id, ctx.task.project_id);
  try {
    const prompt = await aiContinuePrompt({
      prompt_base: base,
      ultima_retomada: last ? { feito: last.done_text, pendente: last.pending_text, onde_parou: last.where_text, relato_original: last.raw_text } : null,
      historico: ctx.checkpoints.slice(0, 4).map((c) => ({ data: c.created_at.slice(0, 10), resumo: c.summary || c.done_text })),
    });
    return { prompt, base, ai: true };
  } catch (err) {
    if (!(err instanceof AiUnavailableError)) throw err;
    // Um prompt salvo pela IA ainda vale; sem IA, o prompt base reflete sempre os dados atuais.
    const stored = last?.ai_generated && last.task_id === ctx.task.id ? last.next_prompt : "";
    return { prompt: stored || base, base, ai: false, ai_error: err.message };
  }
});
