/**
 * Sincronização com o ChatGPT (sem API): a Kedot gera um pedido para colar no chat, o ChatGPT
 * responde com um bloco JSON no formato abaixo e a Kedot transforma isso em projetos, entregas,
 * tarefas, rotina e ideias — sempre comparando com o que já existe, para atualizar em vez de duplicar.
 * Também gera o caminho inverso: um panorama de todos os projetos para colar no chat.
 */
import type { CalendarEvent, Checkpoint, Deliverable, Project, Routine, Settings, Task } from "../types";
import { isActiveProject, projectProgress } from "./progress";
import { formatWeekdays, WEEKDAY_SHORT } from "./routines";
import { formatDateShort, formatDuration, isValidDate, isValidTime, toMin } from "./time";

/* ------------------------------------------------------------------------------------------ */
/* Pedido para o ChatGPT                                                                       */
/* ------------------------------------------------------------------------------------------ */

const TEMPLATE = `{
  "horario_de_trabalho": { "inicio": "08:00", "fim": "18:00" },
  "rotina": [
    { "titulo": "Academia", "dias": ["seg", "qua", "sex"], "inicio": "06:30", "fim": "07:30" }
  ],
  "projetos": [
    {
      "nome": "Nome do projeto",
      "objetivo": "Resultado que quero alcançar",
      "prazo": null,
      "etapa": "Etapa atual",
      "proximo_passo": "A próxima ação concreta",
      "entregas": [ { "titulo": "Entrega", "feita": false } ],
      "tarefas": [
        { "titulo": "Tarefa", "descricao": "", "prioridade": "alta", "duracao_min": 45, "prazo": null, "feita": false }
      ]
    }
  ],
  "tarefas_soltas": [],
  "ideias": ["Ideias ainda sem projeto"],
  "perguntas": ["O que você precisa saber de mim para completar a rotina"]
}`;

export function buildImportRequestPrompt(opts: { today: string; projects: Pick<Project, "name" | "stage">[]; routines: Pick<Routine, "title">[] }): string {
  const known = opts.projects.length
    ? opts.projects.map((p) => `- ${p.name}${p.stage ? ` (etapa: ${p.stage})` : ""}`).join("\n")
    : "- (nenhum ainda)";
  const routine = opts.routines.length ? opts.routines.map((r) => r.title).join(", ") : "nenhuma ainda";
  return `Quero organizar minha rotina e meus projetos na Kedot, a agenda que uso no dia a dia. Use tudo o que você sabe sobre mim (memória, nossas conversas e meus projetos aqui no ChatGPT) e monte um resumo completo do que está em andamento.

Regras:
- Responda somente com um bloco de código \`\`\`json, sem texto antes ou depois.
- Não invente. Se não souber algo, use "", null ou lista vazia, e coloque a dúvida em "perguntas".
- Inclua só o que ainda está em andamento ou foi concluído recentemente.
- Hoje é ${opts.today}. Datas em AAAA-MM-DD. Horários em HH:MM (24h).
- "rotina" são compromissos fixos que se repetem (dias: "seg", "ter", "qua", "qui", "sex", "sab", "dom").
- Quebre o trabalho em tarefas concretas de até 2 horas. "prioridade": "alta", "media" ou "baixa". "duracao_min": de 5 a 600.
- "entregas" são os marcos que medem o progresso do projeto; marque "feita": true no que já terminei.
- Projetos que já estão na Kedot (use exatamente o mesmo nome para atualizar, em vez de criar outro):
${known}
- Rotina já cadastrada: ${routine}.

Formato:
\`\`\`json
${TEMPLATE}
\`\`\``;
}

/* ------------------------------------------------------------------------------------------ */
/* Leitura da resposta                                                                          */
/* ------------------------------------------------------------------------------------------ */

export interface RoutineIn { title: string; weekdays: number[]; start_time: string; end_time: string }
export interface TaskIn { title: string; description: string; priority: 1 | 2 | 3; duration_min: number; due_date: string | null; done: boolean }
export interface DeliverableIn { title: string; done: boolean }
export interface ProjectIn { name: string; goal: string; due_date: string | null; stage: string; next_step: string; deliverables: DeliverableIn[]; tasks: TaskIn[] }
export interface ImportDoc {
  hours: { day_start: string; day_end: string } | null;
  routines: RoutineIn[];
  projects: ProjectIn[];
  loose_tasks: TaskIn[];
  ideas: string[];
  questions: string[];
  warnings: string[];
}

export class ImportParseError extends Error {}

/** Acha o JSON na resposta colada: bloco ```json, qualquer bloco ``` ou do primeiro { ao último }. */
export function extractJson(text: string): unknown {
  const candidates: string[] = [];
  for (const m of text.matchAll(/```(?:json|JSON)?\s*\n?([\s\S]*?)```/g)) candidates.push(m[1]);
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first >= 0 && last > first) candidates.push(text.slice(first, last + 1));
  for (const c of candidates) {
    const cleaned = c
      .trim()
      .replace(/[“”]/g, '"')
      .replace(/,\s*([}\]])/g, "$1"); // vírgula sobrando no fim de listas
    try {
      const v = JSON.parse(cleaned);
      if (v && typeof v === "object" && !Array.isArray(v)) return v;
    } catch {
      /* tenta o próximo */
    }
  }
  throw new ImportParseError(
    "Não encontrei o bloco JSON na resposta. Peça ao ChatGPT: “responda só com o bloco json no formato pedido” e cole de novo.",
  );
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : typeof v === "number" ? String(v) : "");
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const bool = (v: unknown) => v === true || v === "true" || v === "sim" || v === 1;
const pick = (o: Record<string, unknown>, ...keys: string[]) => {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k];
  return undefined;
};
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export function normalizeKey(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function parseTime(v: unknown): string | null {
  const s = str(v, 10).toLowerCase();
  const m = s.match(/^(\d{1,2})\s*(?::|h)\s*(\d{2})?$/) ?? s.match(/^(\d{1,2})$/);
  if (!m) return null;
  const out = `${m[1].padStart(2, "0")}:${(m[2] ?? "00").padStart(2, "0")}`;
  return isValidTime(out) ? out : null;
}

export function parseDate(v: unknown): string | null {
  const s = str(v, 20);
  const raw: string = s; // isValidDate estreita o tipo de `s`
  if (isValidDate(s)) return s;
  const br = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (br) {
    const iso = `${br[3]}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}`;
    return isValidDate(iso) ? iso : null;
  }
  return null;
}

function parsePriority(v: unknown): 1 | 2 | 3 {
  if (v === 1 || v === 2 || v === 3) return v;
  const s = normalizeKey(str(v, 20));
  if (s.startsWith("alt") || s === "1" || s === "high") return 1;
  if (s.startsWith("baix") || s === "3" || s === "low") return 3;
  return 2;
}

function parseDuration(v: unknown): number {
  let n = NaN;
  if (typeof v === "number") n = v;
  else {
    const s = str(v, 20).toLowerCase().replace(",", ".");
    const hm = s.match(/([\d.]+)\s*h(?:oras?)?\s*(?:e\s*)?(\d+)?/); // 1h, 1h30, 1 hora e 30
    const m = s.match(/([\d.]+)\s*(?:min|m\b)/);
    if (hm) n = parseFloat(hm[1]) * 60 + (hm[2] ? parseFloat(hm[2]) : 0);
    else if (m) n = parseFloat(m[1]);
    else n = parseFloat(s);
  }
  if (!Number.isFinite(n)) return 45;
  return Math.min(600, Math.max(5, Math.round(n / 5) * 5));
}

const DAY_TOKENS: Record<string, number> = {
  dom: 0, domingo: 0, seg: 1, segunda: 1, ter: 2, terca: 2, qua: 3, quarta: 3, qui: 4, quinta: 4, sex: 5, sexta: 5, sab: 6, sabado: 6,
  sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6,
};

function dayToken(raw: string): number | null {
  const t = normalizeKey(raw).replace(/ feira$/, "").split(" ")[0];
  if (t in DAY_TOKENS) return DAY_TOKENS[t];
  const short = t.slice(0, 3);
  return short in DAY_TOKENS ? DAY_TOKENS[short] : null;
}

export function parseWeekdays(v: unknown): number[] {
  const parts: unknown[] = Array.isArray(v) ? v : [v];
  const out = new Set<number>();
  for (const p of parts) {
    if (typeof p === "number" && p >= 0 && p <= 6) {
      out.add(p);
      continue;
    }
    const s = normalizeKey(str(p, 80));
    if (!s) continue;
    if (/todos|diari|todo dia|every/.test(s)) [0, 1, 2, 3, 4, 5, 6].forEach((d) => out.add(d));
    if (/uteis|util|weekday/.test(s)) [1, 2, 3, 4, 5].forEach((d) => out.add(d));
    if (/fim de semana|fins de semana|weekend/.test(s)) [0, 6].forEach((d) => out.add(d));
    const range = s.match(/^(\w+)(?: feira)? (?:a|ate) (\w+)/);
    if (range) {
      const a = dayToken(range[1]);
      const b = dayToken(range[2]);
      if (a !== null && b !== null) for (let d = a; ; d = (d + 1) % 7) {
        out.add(d);
        if (d === b) break;
      }
      continue;
    }
    for (const w of s.split(/ e | |,/)) {
      const d = dayToken(w);
      if (d !== null) out.add(d);
    }
  }
  return [...out].sort();
}

function parseTask(v: unknown): TaskIn | null {
  if (typeof v === "string") v = { titulo: v };
  const o = obj(v);
  const title = str(pick(o, "titulo", "title", "nome", "tarefa"), 200);
  if (!title) return null;
  const status = normalizeKey(str(pick(o, "status"), 30));
  return {
    title,
    description: str(pick(o, "descricao", "description", "detalhes"), 4000),
    priority: parsePriority(pick(o, "prioridade", "priority")),
    duration_min: parseDuration(pick(o, "duracao_min", "duracao", "duration_min", "duration")),
    due_date: parseDate(pick(o, "prazo", "due_date", "data")),
    done: bool(pick(o, "feita", "concluida", "done")) || status.startsWith("conclu") || status === "feita" || status === "done",
  };
}

export const IMPORT_LIMITS = { projects: 30, deliverables: 40, tasks: 60, routines: 30, ideas: 50 } as const;

export function parseImport(text: string): ImportDoc {
  const root = obj(extractJson(text));
  const warnings: string[] = [];
  const cap = <T,>(items: T[], max: number, what: string): T[] => {
    if (items.length > max) warnings.push(`Só os primeiros ${max} itens de ${what} foram considerados.`);
    return items.slice(0, max);
  };

  const h = obj(pick(root, "horario_de_trabalho", "horario", "expediente"));
  const ds = parseTime(pick(h, "inicio", "start"));
  const de = parseTime(pick(h, "fim", "end"));
  let hours: ImportDoc["hours"] = null;
  if (ds && de && toMin(de) > toMin(ds)) hours = { day_start: ds, day_end: de };
  else if (ds || de) warnings.push("O horário de trabalho veio incompleto e foi ignorado.");

  const routines: RoutineIn[] = [];
  for (const r of cap(list(pick(root, "rotina", "rotinas", "routines")), IMPORT_LIMITS.routines, "rotina")) {
    const o = obj(r);
    const title = str(pick(o, "titulo", "title", "nome"), 200);
    const start = parseTime(pick(o, "inicio", "start"));
    const end = parseTime(pick(o, "fim", "end"));
    const weekdays = parseWeekdays(pick(o, "dias", "days", "dia"));
    if (!title) continue;
    if (!start || !end || toMin(end) <= toMin(start) || !weekdays.length) {
      warnings.push(`Rotina “${title}” ignorada: faltam dias ou horários válidos.`);
      continue;
    }
    routines.push({ title, weekdays, start_time: start, end_time: end });
  }

  const projects: ProjectIn[] = [];
  for (const p of cap(list(pick(root, "projetos", "projects")), IMPORT_LIMITS.projects, "projetos")) {
    const o = obj(p);
    const name = str(pick(o, "nome", "name", "titulo"), 120);
    if (!name) continue;
    const deliverables = cap(list(pick(o, "entregas", "deliverables", "marcos")), IMPORT_LIMITS.deliverables, `entregas de ${name}`)
      .map((d) => {
        const od = typeof d === "string" ? { titulo: d } : obj(d);
        const title = str(pick(od, "titulo", "title", "nome"), 200);
        return title ? { title, done: bool(pick(od, "feita", "concluida", "done")) } : null;
      })
      .filter((d): d is DeliverableIn => !!d);
    const tasks = cap(list(pick(o, "tarefas", "tasks")), IMPORT_LIMITS.tasks, `tarefas de ${name}`)
      .map(parseTask)
      .filter((t): t is TaskIn => !!t);
    projects.push({
      name,
      goal: str(pick(o, "objetivo", "goal"), 2000),
      due_date: parseDate(pick(o, "prazo", "due_date")),
      stage: str(pick(o, "etapa", "stage", "fase"), 200),
      next_step: str(pick(o, "proximo_passo", "next_step", "proxima_acao"), 500),
      deliverables,
      tasks,
    });
  }

  const loose_tasks = cap(list(pick(root, "tarefas_soltas", "tarefas", "tasks")), IMPORT_LIMITS.tasks, "tarefas soltas")
    .map(parseTask)
    .filter((t): t is TaskIn => !!t);
  const ideas = cap(list(pick(root, "ideias", "ideas")), IMPORT_LIMITS.ideas, "ideias")
    .map((i) => str(typeof i === "string" ? i : pick(obj(i), "texto", "titulo", "text"), 4000))
    .filter(Boolean);
  const questions = list(pick(root, "perguntas", "questions")).map((q) => str(q, 500)).filter(Boolean).slice(0, 20);

  if (!hours && !routines.length && !projects.length && !loose_tasks.length && !ideas.length) {
    throw new ImportParseError("O JSON foi lido, mas não tem projetos, tarefas, rotina nem ideias. Confira se o ChatGPT usou o formato pedido.");
  }
  return { hours, routines, projects, loose_tasks, ideas, questions, warnings };
}

/* ------------------------------------------------------------------------------------------ */
/* Comparação com o que já existe                                                              */
/* ------------------------------------------------------------------------------------------ */

export type ImportAction = "create" | "update" | "complete" | "exists";

export interface ImportItem {
  key: string;
  kind: "settings" | "routine" | "project" | "deliverable" | "task" | "idea";
  action: ImportAction;
  label: string;
  detail: string;
  /** Item do qual este depende (entrega ou tarefa de um projeto novo). */
  parent?: string;
  existingId?: string;
}

export interface ExistingData {
  settings: Pick<Settings, "day_start" | "day_end">;
  projects: Project[];
  deliverables: Deliverable[];
  tasks: Task[];
  routines: Routine[];
  inbox_items: { text: string; status: string }[];
}

const PRIORITY_WORD = { 1: "alta", 2: "média", 3: "baixa" } as const;

function taskDetail(t: TaskIn) {
  return [`prioridade ${PRIORITY_WORD[t.priority]}`, formatDuration(t.duration_min), t.due_date && `prazo ${formatDateShort(t.due_date)}`].filter(Boolean).join(" · ");
}

/** Monta a lista revisável. As chaves são estáveis para o mesmo texto: a aplicação refaz o cálculo no servidor. */
export function planImport(doc: ImportDoc, ex: ExistingData): ImportItem[] {
  const items: ImportItem[] = [];

  if (doc.hours && (doc.hours.day_start !== ex.settings.day_start || doc.hours.day_end !== ex.settings.day_end)) {
    items.push({
      key: "s",
      kind: "settings",
      action: "update",
      label: "Horário de trabalho",
      detail: `${ex.settings.day_start}–${ex.settings.day_end} → ${doc.hours.day_start}–${doc.hours.day_end}`,
    });
  }

  doc.routines.forEach((r, i) => {
    const same = ex.routines.find((x) => normalizeKey(x.title) === normalizeKey(r.title));
    const detail = `${formatWeekdays(r.weekdays)} · ${r.start_time}–${r.end_time}`;
    if (!same) return items.push({ key: `r${i}`, kind: "routine", action: "create", label: r.title, detail });
    const changed = same.start_time !== r.start_time || same.end_time !== r.end_time || same.weekdays.join() !== r.weekdays.join() || !same.active;
    items.push({ key: `r${i}`, kind: "routine", action: changed ? "update" : "exists", label: r.title, detail, existingId: same.id });
  });

  const openTaskKey = (projectId: string | null, title: string) =>
    ex.tasks.find((t) => t.project_id === projectId && t.status !== "canceled" && normalizeKey(t.title) === normalizeKey(title));

  /** projectId undefined = projeto novo: nada a comparar. */
  const pushTasks = (tasks: TaskIn[], prefix: string, projectId: string | null | undefined, parent?: string) => {
    tasks.forEach((t, i) => {
      const key = `${prefix}t${i}`;
      const same = projectId === undefined ? undefined : openTaskKey(projectId, t.title);
      if (!same) {
        if (t.done) return; // tarefa nova já concluída: não há o que agendar
        return items.push({ key, kind: "task", action: "create", label: t.title, detail: taskDetail(t), parent });
      }
      const complete = t.done && same.status !== "done";
      items.push({ key, kind: "task", action: complete ? "complete" : "exists", label: t.title, detail: complete ? "marcar como concluída" : taskDetail(t), parent, existingId: same.id });
    });
  };

  doc.projects.forEach((p, i) => {
    const key = `p${i}`;
    const same = ex.projects.find((x) => normalizeKey(x.name) === normalizeKey(p.name));
    if (!same) {
      items.push({ key, kind: "project", action: "create", label: p.name, detail: [p.stage && `etapa: ${p.stage}`, p.next_step && `próximo: ${p.next_step}`].filter(Boolean).join(" · ") });
    } else {
      const changes = projectChanges(same, p);
      items.push({
        key,
        kind: "project",
        action: changes.length ? "update" : "exists",
        label: same.name,
        detail: changes.length ? changes.map((c) => c.text).join(" · ") : "sem mudanças",
        existingId: same.id,
      });
    }
    const parent = same ? undefined : key;
    p.deliverables.forEach((d, j) => {
      const dk = `${key}d${j}`;
      const existing = same ? ex.deliverables.find((x) => x.project_id === same.id && normalizeKey(x.title) === normalizeKey(d.title)) : undefined;
      if (!existing) return items.push({ key: dk, kind: "deliverable", action: "create", label: d.title, detail: d.done ? "entrega já feita" : "entrega", parent });
      const complete = d.done && !existing.done;
      items.push({ key: dk, kind: "deliverable", action: complete ? "complete" : "exists", label: d.title, detail: complete ? "marcar como feita" : "entrega", existingId: existing.id });
    });
    pushTasks(p.tasks, key, same?.id, parent);
  });

  pushTasks(doc.loose_tasks, "l", null);

  doc.ideas.forEach((idea, i) => {
    const dup = ex.inbox_items.some((x) => x.status === "open" && normalizeKey(x.text) === normalizeKey(idea));
    items.push({ key: `i${i}`, kind: "idea", action: dup ? "exists" : "create", label: idea, detail: "caixa de entrada" });
  });

  return items;
}

export function projectChanges(current: Pick<Project, "goal" | "stage" | "next_step" | "due_date">, p: ProjectIn) {
  const out: { field: "goal" | "stage" | "next_step" | "due_date"; value: string; text: string }[] = [];
  if (p.stage && p.stage !== current.stage) out.push({ field: "stage", value: p.stage, text: `etapa: ${p.stage}` });
  if (p.next_step && p.next_step !== current.next_step) out.push({ field: "next_step", value: p.next_step, text: `próximo: ${p.next_step}` });
  if (p.goal && p.goal !== current.goal) out.push({ field: "goal", value: p.goal, text: "objetivo atualizado" });
  if (p.due_date && p.due_date !== current.due_date) out.push({ field: "due_date", value: p.due_date, text: `prazo ${formatDateShort(p.due_date)}` });
  return out;
}

/* ------------------------------------------------------------------------------------------ */
/* Panorama para colar no chat                                                                 */
/* ------------------------------------------------------------------------------------------ */

export function buildOverviewPrompt(d: {
  today: string;
  settings: Pick<Settings, "day_start" | "day_end" | "timezone">;
  projects: Project[];
  deliverables: Deliverable[];
  tasks: Task[];
  checkpoints: Checkpoint[];
  routines: Routine[];
  events: CalendarEvent[];
}): string {
  const lines: string[] = [];
  lines.push(`Este é o panorama atual da minha agenda na Kedot (${formatDateShort(d.today)}). Use como base desta conversa.`);
  lines.push("");
  lines.push(`Horário de trabalho: ${d.settings.day_start}–${d.settings.day_end} (${d.settings.timezone}).`);
  const routines = d.routines.filter((r) => r.active);
  if (routines.length) {
    lines.push("Rotina fixa:");
    for (const r of routines) lines.push(`- ${r.title}: ${formatWeekdays(r.weekdays)}, ${r.start_time}–${r.end_time}`);
  }
  const upcoming = d.events.filter((e) => e.date >= d.today).sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time)).slice(0, 10);
  if (upcoming.length) {
    lines.push("Próximos compromissos:");
    for (const e of upcoming) lines.push(`- ${formatDateShort(e.date)} ${e.start_time}–${e.end_time}: ${e.title}`);
  }

  const active = d.projects.filter(isActiveProject);
  const openTasks = (pid: string | null) =>
    d.tasks.filter((t) => t.project_id === pid && t.status !== "done" && t.status !== "canceled").sort((a, b) => a.priority - b.priority);
  const taskLine = (t: Task) =>
    `  - ${t.title} (${PRIORITY_WORD[t.priority]}, ${formatDuration(t.duration_min)}${t.due_date ? `, prazo ${formatDateShort(t.due_date)}` : ""}${
      t.scheduled_date ? `, agendada ${formatDateShort(t.scheduled_date)}${t.scheduled_start ? ` ${t.scheduled_start}` : ""}` : ""
    }${t.status === "doing" ? ", em andamento" : t.status === "paused" ? ", pausada" : ""})`;

  lines.push("");
  lines.push(`Projetos (${active.length}):`);
  for (const p of active) {
    const delivs = d.deliverables.filter((x) => x.project_id === p.id);
    const prog = projectProgress(p, delivs);
    const last = [...d.checkpoints].filter((c) => c.project_id === p.id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0];
    lines.push("");
    lines.push(`## ${p.name}`);
    if (p.goal) lines.push(`Objetivo: ${p.goal}`);
    lines.push(`Progresso: ${prog.label}${p.due_date ? ` · prazo ${formatDateShort(p.due_date)}` : ""}`);
    if (p.stage) lines.push(`Etapa: ${p.stage}`);
    if (p.next_step) lines.push(`Próximo passo: ${p.next_step}`);
    const pending = delivs.filter((x) => !x.done).map((x) => x.title);
    if (pending.length) lines.push(`Entregas pendentes: ${pending.join("; ")}`);
    if (last?.where_text) lines.push(`Onde parei: ${last.where_text}`);
    const tasks = openTasks(p.id);
    if (tasks.length) {
      lines.push("Tarefas abertas:");
      for (const t of tasks.slice(0, 12)) lines.push(taskLine(t));
      if (tasks.length > 12) lines.push(`  - …e mais ${tasks.length - 12}`);
    }
  }
  const loose = openTasks(null);
  if (loose.length) {
    lines.push("");
    lines.push("Tarefas sem projeto:");
    for (const t of loose.slice(0, 12)) lines.push(taskLine(t));
  }
  lines.push("");
  lines.push(
    "Primeiro, confirme em até 5 linhas o que entendeu. Depois me diga o que deveria ser prioridade hoje e se algo está travado ou atrasado. Quando eu pedir um resumo atualizado, responda no formato JSON da Kedot.",
  );
  return lines.join("\n");
}

export { WEEKDAY_SHORT };
