import { describe, expect, it } from "vitest";
import type { Checkpoint, Deliverable, Project, Settings, Task } from "../types";
import { DEFAULT_SETTINGS } from "../types";
import { buildPlan, validateBlocks } from "./planner";
import { deliveryChange, projectProgress } from "./progress";
import { buildBasePrompt, isNewChatUrl, MAX_PREFILL_URL, newChatUrl, openUrlFor, resolveDestination } from "./prompts";
import { dueReminders, remindersFor, upcomingReminders } from "./reminders";
import { addDays, localDate, localTime, zonedToUtc } from "./time";

const now = "2026-12-13T00:00:00.000Z";
function task(id: string, over: Partial<Task> = {}): Task {
  return {
    id, user_id: "u", created_at: now, updated_at: now, project_id: "p1", title: `Tarefa ${id}`, description: "",
    priority: 2, duration_min: 60, due_date: null, status: "todo", depends_on: [], scheduled_date: null,
    scheduled_start: null, is_focus: false, remind: false, destination: null, destination_url: null,
    started_at: null, worked_min: 0, completed_at: null, ...over,
  };
}
const project: Project = {
  id: "p1", user_id: "u", created_at: now, updated_at: now, name: "WELL WIN", goal: "Lançar o módulo de Price Action",
  due_date: null, stage: "Gravação", next_step: "Criar exercício", chatgpt_url: "https://chatgpt.com/c/x",
  claude_url: "https://claude.ai/chat/y", default_destination: "claude", archived: false, delivered_at: null,
};
const settings: Settings = { user_id: "u", ...DEFAULT_SETTINGS };

describe("fuso horário", () => {
  it("converte horário de Maceió (UTC-3) para UTC", () => {
    expect(zonedToUtc("2026-12-13", "08:00", "America/Maceio").toISOString()).toBe("2026-12-13T11:00:00.000Z");
    const at = new Date("2026-12-14T02:30:00Z");
    expect(localDate(at, "America/Maceio")).toBe("2026-12-13");
    expect(localTime(at, "America/Maceio")).toBe("23:30");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("progresso", () => {
  it("conta entregas concluídas", () => {
    const d = (id: string, done: boolean): Deliverable => ({ id, user_id: "u", created_at: now, updated_at: now, project_id: "p1", title: id, done, done_at: null, position: 0 });
    expect(projectProgress(project, [d("a", true), d("b", true), d("c", false), d("e", false), d("f", false)]).label).toBe("2 de 5 entregas concluídas");
  });
  it("mostra a etapa quando não há entregas", () => {
    expect(projectProgress(project, []).label).toBe("Etapa: Gravação");
  });
});

describe("projeto entregue", () => {
  const d = (done: boolean, project_id = "p1") => ({ project_id, done });
  const open = { id: "p1", delivered_at: null };
  const delivered = { id: "p1", delivered_at: now };
  it("entrega ao concluir a última entrega, sem olhar outros projetos", () => {
    expect(deliveryChange(open, [d(true), d(true), d(false, "p2")], false, now)).toEqual({ delivered_at: now });
    expect(deliveryChange(open, [d(true), d(false)], false, now)).toBeNull();
    expect(deliveryChange(open, [], false, now)).toBeNull();
  });
  it("reabre quando surge uma entrega pendente", () => {
    expect(deliveryChange(delivered, [d(true), d(false)], true, now)).toEqual({ delivered_at: null });
  });
  it("mantém entregue o projeto marcado à mão com pendências", () => {
    expect(deliveryChange(delivered, [d(true), d(false)], false, now)).toBeNull();
  });
});

describe("planejador", () => {
  const events = [{ date: "2026-12-13", start_time: "10:00", end_time: "11:00", title: "Reunião" }];

  it("evita compromissos fixos e sobreposições", () => {
    const r = buildPlan({ date: "2026-12-13", windowStart: "09:00", windowEnd: "13:00", events, tasks: [task("a"), task("b"), task("c", { duration_min: 30 })] });
    const issues = validateBlocks(r.blocks, { date: "2026-12-13", windowStart: "09:00", windowEnd: "13:00", events, tasks: [task("a"), task("b"), task("c")] });
    expect(issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(r.blocks.some((b) => b.start < "11:00" && b.end > "10:00")).toBe(false);
  });

  it("sugere outro dia para o que não cabe", () => {
    const r = buildPlan({ date: "2026-12-13", windowStart: "09:00", windowEnd: "10:00", events: [], tasks: [task("a"), task("b")] });
    expect(r.blocks).toHaveLength(1);
    expect(r.unscheduled).toEqual([{ task_id: expect.any(String), suggested_date: "2026-12-14", reason: "Não cabe no tempo disponível" }]);
  });

  it("respeita dependências mesmo se a IA inverter a ordem", () => {
    const tasks = [task("a"), task("b", { depends_on: ["a"] })];
    const r = buildPlan({ date: "2026-12-13", windowStart: "09:00", windowEnd: "12:00", events: [], tasks, ranking: ["b", "a"] });
    const a = r.blocks.find((x) => x.task_id === "a")!;
    const b = r.blocks.find((x) => x.task_id === "b")!;
    expect(b.start >= a.end).toBe(true);
  });

  it("não agenda antes do horário atual", () => {
    const r = buildPlan({ date: "2026-12-13", windowStart: "08:00", windowEnd: "18:00", events: [], tasks: [task("a")], nowMin: 14 * 60 + 2 });
    expect(r.blocks[0].start).toBe("14:05");
  });

  it("limita as prioridades do dia a três", () => {
    const r = buildPlan({ date: "2026-12-13", windowStart: "08:00", windowEnd: "18:00", events: [], tasks: ["a", "b", "c", "d"].map((i) => task(i, { duration_min: 30 })) });
    expect(r.focus).toHaveLength(3);
  });

  it("detecta edições inválidas", () => {
    const tasks = [task("a"), task("b", { depends_on: ["a"] })];
    const issues = validateBlocks(
      [{ task_id: "a", start: "09:00", end: "10:30" }, { task_id: "b", start: "10:00", end: "11:00" }],
      { date: "2026-12-13", windowStart: "09:00", windowEnd: "12:00", events, tasks },
    );
    const msgs = issues.map((i) => i.message).join(" | ");
    expect(msgs).toContain("colide com “Reunião”");
    expect(msgs).toContain("começa antes de terminar");
  });
});

describe("prompts e destino", () => {
  it("herda o destino do projeto e permite sobrescrever na tarefa", () => {
    expect(resolveDestination(task("a"), project)).toEqual({ destination: "claude", url: "https://claude.ai/chat/y", inherited: true });
    expect(resolveDestination(task("a", { destination: "chatgpt" }), project).url).toBe("https://chatgpt.com/c/x");
    expect(resolveDestination(task("a", { destination_url: "https://claude.ai/project/z" }), project).inherited).toBe(false);
  });

  it("sem projeto, o destino padrão é o ChatGPT", () => {
    expect(resolveDestination(task("a"), null)).toEqual({ destination: "chatgpt", url: null, inherited: true });
  });

  it("preenche o prompt no link de conversa nova, mas não em conversas existentes", () => {
    const fresh = newChatUrl("chatgpt", "Olá & até já");
    expect(fresh).toBe("https://chatgpt.com/?q=Ol%C3%A1+%26+at%C3%A9+j%C3%A1");
    expect(newChatUrl("claude", "x")).toBe("https://claude.ai/new?q=x");
    expect(openUrlFor("https://claude.ai/new", "oi")).toEqual({ url: "https://claude.ai/new?q=oi", prefilled: true });
    expect(openUrlFor("https://chatgpt.com/c/abc", "oi")).toEqual({ url: "https://chatgpt.com/c/abc", prefilled: false });
    expect(isNewChatUrl("https://claude.ai/project/z")).toBe(false);
    expect(newChatUrl("chatgpt", "a".repeat(MAX_PREFILL_URL))).toBeNull();
  });

  it("monta o prompt base com a última retomada", () => {
    const cp: Checkpoint = {
      id: "c1", user_id: "u", created_at: now, updated_at: now, project_id: "p1", task_id: "a", raw_text: "",
      done_text: "Estrutura da aula pronta.", pending_text: "Exercício e gabarito.", where_text: "Criar o exercício de confirmação do rompimento.",
      summary: "", next_prompt: "", ai_generated: false,
    };
    const p = buildBasePrompt({ project, task: task("a", { title: "Preparar aula sobre falso rompimento", duration_min: 45 }), deliverables: [], checkpoints: [cp] });
    for (const s of ["## Contexto", "Estrutura da aula pronta.", "Criar o exercício", "## Restrições", "45 min", "## Resultado esperado", "## Confirme"]) {
      expect(p).toContain(s);
    }
  });
});

describe("lembretes", () => {
  const t = task("a", { remind: true, scheduled_date: "2026-12-13", scheduled_start: "14:00", duration_min: 45 });

  it("inclui planejar, fechar e blocos selecionados", () => {
    const r = remindersFor(settings, [t], [project], ["2026-12-13"]);
    expect(r.map((x) => x.kind)).toEqual(["plan", "block", "close"]);
    expect(r[1].title).toBe("WELL WIN · 45 min");
    expect(r[1].url).toBe("/tarefa/a");
  });

  it("dispara apenas dentro da janela e some quando a tarefa é concluída", () => {
    const at = new Date("2026-12-13T17:03:00Z"); // 14:03 em Maceió
    expect(dueReminders(settings, [t], [project], at).map((r) => r.kind)).toEqual(["block"]);
    expect(dueReminders(settings, [{ ...t, status: "done" }], [project], at)).toEqual([]);
    expect(dueReminders(settings, [{ ...t, status: "canceled" }], [project], at)).toEqual([]);
  });

  it("reagendar muda a chave e o horário do aviso", () => {
    const before = remindersFor(settings, [t], [project], ["2026-12-13"]).find((r) => r.kind === "block")!;
    const after = remindersFor(settings, [{ ...t, scheduled_start: "16:00" }], [project], ["2026-12-13"]).find((r) => r.kind === "block")!;
    expect(after.key).not.toBe(before.key);
    expect(dueReminders(settings, [{ ...t, scheduled_start: "16:00" }], [project], new Date("2026-12-13T17:03:00Z"))).toEqual([]);
  });

  it("respeita a desativação de cada tipo", () => {
    const off = { ...settings, remind_plan: false, remind_close: false, remind_blocks: false };
    expect(remindersFor(off, [t], [project], ["2026-12-13"])).toEqual([]);
  });

  it("lista os próximos avisos", () => {
    const up = upcomingReminders(settings, [t], [project], new Date("2026-12-13T12:00:00Z"));
    expect(up[0].kind).toBe("block");
  });
});
