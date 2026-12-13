import * as z from "zod/v4";
import { route, readJson } from "@/lib/server/http";
import { getRepo } from "@/lib/server/repo";
import { HttpError } from "@/lib/server/auth";
import { AiUnavailableError, aiContinuePrompt, aiSummarizeCheckpoint } from "@/lib/server/ai";
import { loadTaskContext } from "@/lib/server/task-context";
import { buildBasePrompt } from "@/lib/domain/prompts";
import type { Checkpoint } from "@/lib/types";

const body = z.object({
  task_id: z.string().uuid(),
  raw_text: z.string().max(8000),
  done_text: z.string().max(4000),
  pending_text: z.string().max(4000),
  where_text: z.string().max(4000),
});

/**
 * Prepara a revisão de um ponto de retomada: a IA organiza o relato, sugere a atualização
 * do projeto e escreve o próximo prompt. Nada é salvo aqui; o usuário revisa antes.
 */
export const POST = route(async (req) => {
  const input = body.parse(await readJson(req));
  if (!input.raw_text.trim() && !input.done_text.trim() && !input.where_text.trim()) {
    throw new HttpError(400, "Conte o que foi feito ou onde você parou");
  }
  const repo = await getRepo();
  const ctx = await loadTaskContext(repo, input.task_id);
  const { project, task, deliverables } = ctx;

  const draft: Checkpoint = {
    id: "draft", user_id: "", created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    project_id: task.project_id, task_id: task.id, raw_text: input.raw_text,
    done_text: input.done_text || input.raw_text, pending_text: input.pending_text, where_text: input.where_text,
    summary: "", next_prompt: "", ai_generated: false,
  };

  try {
    const s = await aiSummarizeCheckpoint(
      {
        projeto: project ? { nome: project.name, objetivo: project.goal, etapa: project.stage, proximo_passo: project.next_step } : null,
        tarefa: { titulo: task.title, descricao: task.description },
        entregas_abertas: deliverables.filter((d) => !d.done).map((d) => ({ id: d.id, titulo: d.title })),
        relato: { texto_livre: input.raw_text, feito: input.done_text, pendente: input.pending_text, onde_parou: input.where_text },
      },
      deliverables.map((d) => d.id),
    );
    const updated: Checkpoint = { ...draft, done_text: s.done_text, pending_text: s.pending_text, where_text: s.where_text, summary: s.summary };
    const base = buildBasePrompt({ ...ctx, checkpoints: [updated, ...ctx.checkpoints] });
    const prompt = await aiContinuePrompt({ prompt_base: base, ultima_retomada: { feito: s.done_text, pendente: s.pending_text, onde_parou: s.where_text } });
    return {
      ai: true,
      suggestion: {
        done_text: s.done_text,
        pending_text: s.pending_text,
        where_text: s.where_text,
        summary: s.summary,
        project_update: project ? { stage: s.stage, next_step: s.next_step } : null,
        completed_deliverable_ids: s.completed_deliverable_ids,
        next_prompt: prompt,
      },
    };
  } catch (err) {
    if (!(err instanceof AiUnavailableError)) throw err;
    const summary = (input.where_text || input.done_text || input.raw_text).split("\n")[0].slice(0, 200);
    return {
      ai: false,
      ai_error: err.message,
      suggestion: {
        done_text: draft.done_text,
        pending_text: input.pending_text,
        where_text: input.where_text,
        summary,
        project_update: project ? { stage: project.stage, next_step: input.where_text || project.next_step } : null,
        completed_deliverable_ids: [] as string[],
        next_prompt: "",
      },
    };
  }
});
