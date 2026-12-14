import { describe, expect, it } from "vitest";
import type { Deliverable, Project, Routine, Task } from "../types";
import { buildImportRequestPrompt, buildOverviewPrompt, ImportParseError, parseImport, parseWeekdays, planImport, type ExistingData } from "./chatgpt-sync";
import { commitmentsOn, weekdayOf } from "./routines";

const now = "2026-12-13T00:00:00.000Z";
const owned = { user_id: "u", created_at: now, updated_at: now };

const answer = `Claro! Aqui está:

\`\`\`json
{
  "horario_de_trabalho": { "inicio": "8h", "fim": "18:30" },
  "rotina": [
    { "titulo": "Academia", "dias": ["seg", "qua", "sex"], "inicio": "6:30", "fim": "07:30" },
    { "titulo": "Almoço", "dias": "seg a sex", "inicio": "12:00", "fim": "13:00" },
    { "titulo": "Sem horário", "dias": ["seg"] }
  ],
  "projetos": [
    {
      "nome": "well win",
      "objetivo": "Lançar o módulo",
      "prazo": "20/12/2026",
      "etapa": "Gravação",
      "proximo_passo": "Gravar aula 3",
      "entregas": [ { "titulo": "Aula 1", "feita": true }, { "titulo": "Aula 4", "feita": false } ],
      "tarefas": [
        { "titulo": "Gravar aula 3", "prioridade": "alta", "duracao_min": "1h30", "prazo": null },
        { "titulo": "Editar aula 2", "prioridade": "media", "duracao_min": 60, "feita": true }
      ]
    },
    { "nome": "Podcast", "etapa": "Ideia", "tarefas": [ "Listar convidados" ] }
  ],
  "tarefas_soltas": [ { "titulo": "Pagar contador", "prioridade": "baixa", "duracao_min": 15 } ],
  "ideias": ["Curso de opções"],
  "perguntas": ["Qual o prazo do Podcast?"],
}
\`\`\`
Qualquer coisa me avise.`;

const project: Project = {
  id: "p1", ...owned, name: "WELL WIN", goal: "Lançar o módulo", due_date: null, stage: "Produção", next_step: "Criar exercício",
  chatgpt_url: null, claude_url: null, default_destination: "chatgpt", archived: false, delivered_at: null,
};
const deliv = (id: string, title: string, done: boolean): Deliverable => ({ id, ...owned, project_id: "p1", title, done, done_at: null, position: 0 });
const task = (id: string, title: string, over: Partial<Task> = {}): Task => ({
  id, ...owned, project_id: "p1", title, description: "", priority: 2, duration_min: 60, due_date: null, status: "todo", depends_on: [],
  scheduled_date: null, scheduled_start: null, is_focus: false, remind: false, destination: null, destination_url: null,
  started_at: null, worked_min: 0, completed_at: null, ...over,
});
const routine: Routine = { id: "r1", ...owned, title: "academia", weekdays: [1, 3, 5], start_time: "06:30", end_time: "07:30", active: true };

const existing: ExistingData = {
  settings: { day_start: "08:00", day_end: "18:00" },
  projects: [project],
  deliverables: [deliv("d1", "Aula 1", false), deliv("d2", "Aula 2", true)],
  tasks: [task("t1", "Editar aula 2")],
  routines: [routine],
  inbox_items: [],
};

describe("importação do ChatGPT", () => {
  it("lê o JSON mesmo com texto em volta, vírgula sobrando e formatos variados", () => {
    const doc = parseImport(answer);
    expect(doc.hours).toEqual({ day_start: "08:00", day_end: "18:30" });
    expect(doc.routines.map((r) => [r.title, r.weekdays.join(), r.start_time])).toEqual([
      ["Academia", "1,3,5", "06:30"],
      ["Almoço", "1,2,3,4,5", "12:00"],
    ]);
    expect(doc.warnings.some((w) => w.includes("Sem horário"))).toBe(true);
    expect(doc.projects[0]).toMatchObject({ name: "well win", due_date: "2026-12-20", stage: "Gravação" });
    expect(doc.projects[0].tasks[0]).toMatchObject({ priority: 1, duration_min: 90 });
    expect(doc.projects[1].tasks[0].title).toBe("Listar convidados");
    expect(doc.loose_tasks[0]).toMatchObject({ title: "Pagar contador", priority: 3, duration_min: 15 });
    expect(doc.ideas).toEqual(["Curso de opções"]);
    expect(doc.questions).toEqual(["Qual o prazo do Podcast?"]);
  });

  it("explica quando não há JSON", () => {
    expect(() => parseImport("Seus projetos são WELL WIN e ZORRILLA.")).toThrow(ImportParseError);
  });

  it("atualiza o que existe em vez de duplicar", () => {
    const items = planImport(parseImport(answer), existing);
    const by = (key: string) => items.find((i) => i.key === key)!;
    expect(by("s").action).toBe("update");
    expect(by("r0")).toMatchObject({ action: "exists", existingId: "r1" }); // “Academia” = “academia”
    expect(by("r1").action).toBe("create");
    expect(by("p0")).toMatchObject({ action: "update", existingId: "p1" }); // “well win” = “WELL WIN”
    expect(by("p0").detail).toContain("etapa: Gravação");
    expect(by("p0d0")).toMatchObject({ action: "complete", existingId: "d1" });
    expect(by("p0d1").action).toBe("create");
    expect(by("p0t0").action).toBe("create");
    expect(by("p0t1")).toMatchObject({ action: "complete", existingId: "t1" });
    expect(by("p1")).toMatchObject({ action: "create" });
    expect(by("p1t0")).toMatchObject({ action: "create", parent: "p1" });
    expect(by("lt0").action).toBe("create");
    expect(by("i0").action).toBe("create");
  });

  it("uma segunda importação igual não cria nada novo", () => {
    const after: ExistingData = {
      settings: { day_start: "08:00", day_end: "18:30" },
      projects: [{ ...project, stage: "Gravação", next_step: "Gravar aula 3", due_date: "2026-12-20" }],
      deliverables: [deliv("d1", "Aula 1", true), deliv("d3", "Aula 4", false)],
      tasks: [task("t1", "Editar aula 2", { status: "done" }), task("t2", "Gravar aula 3"), task("t3", "Listar convidados", { project_id: "p2" }), task("t4", "Pagar contador", { project_id: null })],
      routines: [routine, { ...routine, id: "r2", title: "Almoço", weekdays: [1, 2, 3, 4, 5], start_time: "12:00", end_time: "13:00" }],
      inbox_items: [{ text: "Curso de opções", status: "open" }],
    };
    after.projects.push({ ...project, id: "p2", name: "Podcast", stage: "Ideia", goal: "", next_step: "" });
    const items = planImport(parseImport(answer), after);
    expect(items.filter((i) => i.action !== "exists").map((i) => i.key)).toEqual([]);
  });

  it("entende os jeitos comuns de escrever os dias", () => {
    expect(parseWeekdays("todos os dias")).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(parseWeekdays("seg a sex")).toEqual([1, 2, 3, 4, 5]);
    expect(parseWeekdays("Segunda-feira e quarta")).toEqual([1, 3]);
    expect(parseWeekdays(["sábado", "domingo"])).toEqual([0, 6]);
    expect(parseWeekdays("sex a seg")).toEqual([0, 1, 5, 6]);
  });

  it("o pedido lista os projetos que já existem", () => {
    const p = buildImportRequestPrompt({ today: "2026-12-13", projects: [project], routines: [routine] });
    expect(p).toContain("- WELL WIN (etapa: Produção)");
    expect(p).toContain("```json");
  });

  it("o panorama traz progresso, próximo passo e tarefas abertas", () => {
    const p = buildOverviewPrompt({
      today: "2026-12-13", settings: { day_start: "08:00", day_end: "18:00", timezone: "America/Maceio" },
      projects: [project], deliverables: existing.deliverables, tasks: [task("t9", "Gravar aula 3", { priority: 1 })],
      checkpoints: [], routines: [routine], events: [],
    });
    expect(p).toContain("## WELL WIN");
    expect(p).toContain("1 de 2 entregas concluídas");
    expect(p).toContain("Próximo passo: Criar exercício");
    expect(p).toContain("Gravar aula 3 (alta");
    expect(p).toContain("academia: seg, qua, sex, 06:30–07:30");
  });
});

describe("rotina fixa", () => {
  it("entra nos compromissos só nos dias certos", () => {
    expect(weekdayOf("2026-12-14")).toBe(1); // segunda
    expect(commitmentsOn("2026-12-14", [], [routine]).map((c) => c.title)).toEqual(["academia"]);
    expect(commitmentsOn("2026-12-15", [], [routine])).toEqual([]);
    expect(commitmentsOn("2026-12-14", [], [{ ...routine, active: false }])).toEqual([]);
  });
});
