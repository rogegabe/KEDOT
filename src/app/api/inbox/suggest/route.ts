import * as z from "zod/v4";
import { route, readJson } from "@/lib/server/http";
import { getRepo } from "@/lib/server/repo";
import { isActiveProject } from "@/lib/domain/progress";
import { AiUnavailableError, aiStructureIdea } from "@/lib/server/ai";

const body = z.object({ text: z.string().trim().min(1).max(4000) });

/** Sugere título, projeto, próxima ação e duração para uma ideia. Sem IA, devolve um rascunho simples. */
export const POST = route(async (req) => {
  const { text } = body.parse(await readJson(req));
  const repo = await getRepo();
  const projects = (await repo.list("projects")).filter(isActiveProject);
  try {
    const suggestion = await aiStructureIdea({ text, projects: projects.map((p) => ({ id: p.id, name: p.name, goal: p.goal })) });
    return { suggestion, ai: true };
  } catch (err) {
    if (!(err instanceof AiUnavailableError)) throw err;
    const lower = text.toLowerCase();
    const match = projects.find((p) => lower.includes(p.name.toLowerCase()));
    const first = text.split(/\n|\. /)[0].trim();
    return {
      ai: false,
      ai_error: err.message,
      suggestion: {
        title: first.length > 90 ? `${first.slice(0, 87)}…` : first.charAt(0).toUpperCase() + first.slice(1),
        project_id: match?.id ?? null,
        next_action: "",
        description: text,
        duration_min: 45,
        priority: 2,
      },
    };
  }
});
