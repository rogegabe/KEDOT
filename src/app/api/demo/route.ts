import { route } from "@/lib/server/http";
import { getRepo } from "@/lib/server/repo";
import { HttpError } from "@/lib/server/auth";
import { addDays, fromMin, localDate, localTime, toMin } from "@/lib/domain/time";

/** Carrega dados demonstrativos (WELL WIN, ZORRILLA, ELK Capital). Todos ficam marcados como demo. */
export const POST = route(async () => {
  const repo = await getRepo();
  if ((await repo.list("projects")).some((p) => p.is_demo)) throw new HttpError(409, "Os dados demonstrativos já estão carregados");
  const settings = await repo.getSettings();
  const now = new Date();
  const today = localDate(now, settings.timezone);
  const nowMin = toMin(localTime(now, settings.timezone));
  let s = Math.max(9 * 60, Math.ceil(nowMin / 15) * 15);
  if (s + 5 * 60 > 23 * 60) s = 9 * 60;
  const at = (offset: number) => fromMin(s + offset);
  const demo = { is_demo: true };

  const [wellwin, zorrilla, elk] = await repo.insertMany("projects", [
    {
      ...demo, name: "WELL WIN", goal: "Lançar o módulo de Price Action com aulas, exercícios e gabaritos.",
      stage: "Produção das aulas", next_step: "Criar o exercício sobre falso rompimento", default_destination: "chatgpt",
      claude_url: "https://claude.ai/new", chatgpt_url: "https://chatgpt.com/", due_date: addDays(today, 20),
    },
    {
      ...demo, name: "ZORRILLA", goal: "Campanha de dezembro com criativos para Reels e remarketing.",
      stage: "Criação dos criativos", next_step: "Roteirizar os 3 primeiros Reels", default_destination: "chatgpt",
      chatgpt_url: "https://chatgpt.com/", claude_url: null, due_date: addDays(today, 10),
    },
    {
      ...demo, name: "ELK Capital", goal: "Robô de execução estável, com critérios de conclusão claros para cada tarefa técnica.",
      stage: "Testes de integração", next_step: "Corrigir a reconexão do websocket", default_destination: "claude",
      claude_url: "https://claude.ai/new", chatgpt_url: null, due_date: null,
    },
  ]);

  await repo.insertMany("deliverables", [
    ...["Roteiro do módulo", "Aula de suporte e resistência", "Aula de falso rompimento", "Exercícios com gabarito", "Revisão final"].map((title, i) => ({
      ...demo, project_id: wellwin.id, title, position: i, done: i < 2, done_at: i < 2 ? now.toISOString() : null,
    })),
    ...["Briefing da campanha", "3 roteiros de Reels", "Peças de remarketing", "Relatório da primeira semana"].map((title, i) => ({
      ...demo, project_id: zorrilla.id, title, position: i, done: i < 1, done_at: i < 1 ? now.toISOString() : null,
    })),
  ]);

  const [aula, , , , websocket] = await repo.insertMany("tasks", [
    {
      ...demo, project_id: wellwin.id, title: "Preparar a aula sobre falso rompimento", priority: 1, duration_min: 45,
      description: "Aula do módulo de Price Action. Falta o exercício e o gabarito comentado.",
      scheduled_date: today, scheduled_start: at(0), is_focus: true, remind: true, due_date: addDays(today, 2),
    },
    {
      ...demo, project_id: wellwin.id, title: "Gravar a aula de pullback", priority: 2, duration_min: 60,
      description: "Gravar depois que a aula de falso rompimento estiver fechada.",
    },
    {
      ...demo, project_id: zorrilla.id, title: "Roteirizar 3 criativos para Reels", priority: 1, duration_min: 60,
      scheduled_date: today, scheduled_start: at(90), is_focus: true, remind: true, due_date: addDays(today, 3),
    },
    {
      ...demo, project_id: zorrilla.id, title: "Revisar a campanha de remarketing", priority: 3, duration_min: 30,
    },
    {
      ...demo, project_id: elk.id, title: "Corrigir a reconexão do websocket", priority: 2, duration_min: 90,
      description: "Critério de conclusão: reconecta sozinho em até 5 s e não duplica ordens.",
      scheduled_date: today, scheduled_start: at(180), is_focus: true, due_date: addDays(today, 1),
    },
  ]);
  // Dependência: gravar depois de preparar.
  const tasks = await repo.list("tasks");
  const gravar = tasks.find((t) => t.is_demo && t.title.startsWith("Gravar"));
  if (gravar) await repo.update("tasks", gravar.id, { depends_on: [aula.id] });

  await repo.insertMany("events", [
    { ...demo, title: "Reunião com o editor", date: today, start_time: at(60), end_time: at(90) },
    { ...demo, title: "Almoço", date: today, start_time: at(150), end_time: at(180) },
  ]);

  await repo.insertMany("checkpoints", [
    {
      ...demo, project_id: wellwin.id, task_id: aula.id,
      raw_text: "Fechei a estrutura da aula. Falta criar um exercício e o gabarito.",
      done_text: "Estrutura da aula pronta.", pending_text: "Criar um exercício e o gabarito comentado.",
      where_text: "Criar um exercício em que o aluno precise decidir se houve confirmação do rompimento.",
      summary: "Estrutura da aula de falso rompimento concluída.",
      next_prompt: "", ai_generated: false,
    },
    {
      ...demo, project_id: elk.id, task_id: websocket.id,
      raw_text: "Reproduzi a queda da conexão. O reconnect não reenvia as assinaturas dos canais.",
      done_text: "Queda da conexão reproduzida em ambiente de teste.", pending_text: "Reenviar as assinaturas após reconectar e evitar ordens duplicadas.",
      where_text: "Implementar o reenvio das assinaturas no handler de reconexão.",
      summary: "Causa da falha de reconexão identificada.",
      next_prompt: "", ai_generated: false,
    },
  ]);

  await repo.insertMany("inbox_items", [
    { ...demo, text: "criar roteiro sobre rompimento falso" },
    { ...demo, text: "ideia: carrossel com 5 erros comuns de remarketing" },
  ]);
  return { ok: true };
});

/** Remove somente os dados demonstrativos. */
export const DELETE = route(async () => {
  const repo = await getRepo();
  for (const table of ["checkpoints", "inbox_items", "events", "routines", "deliverables", "tasks", "projects"] as const) {
    await repo.removeDemo(table);
  }
  const remaining = new Set((await repo.list("tasks")).map((t) => t.id));
  for (const p of await repo.list("plans")) {
    const blocks = p.blocks.filter((b) => remaining.has(b.task_id));
    if (blocks.length !== p.blocks.length || p.unscheduled.some((u) => !remaining.has(u.task_id))) {
      await repo.update("plans", p.id, {
        blocks,
        focus: p.focus.filter((f) => remaining.has(f)),
        unscheduled: p.unscheduled.filter((u) => remaining.has(u.task_id)),
      });
    }
  }
  for (const t of await repo.list("tasks")) {
    if (t.depends_on.some((d) => !remaining.has(d))) await repo.update("tasks", t.id, { depends_on: t.depends_on.filter((d) => remaining.has(d)) });
  }
  return { ok: true };
});
