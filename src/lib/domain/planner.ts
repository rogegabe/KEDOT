import type { CalendarEvent, PlanBlock, Task, Unscheduled } from "../types";
import { addDays, fromMin, isValidTime, toMin } from "./time";

export interface PlanInput {
  date: string;
  windowStart: string;
  windowEnd: string;
  events: Pick<CalendarEvent, "date" | "start_time" | "end_time" | "title">[];
  tasks: Task[];
  /** Ordem sugerida (ex.: pela IA). Ids desconhecidos são ignorados; os ausentes entram depois. */
  ranking?: string[];
  /** Minuto atual do dia, quando o plano é para hoje: nenhum bloco começa antes disso. */
  nowMin?: number;
}

export interface PlanResult {
  blocks: PlanBlock[];
  focus: string[];
  unscheduled: Unscheduled[];
}

type Interval = [number, number];

const ACTIVE: Task["status"][] = ["todo", "doing", "paused"];

/** Tarefas que podem entrar no plano de `date`: abertas e sem agendamento para um dia futuro. */
export function planCandidates(tasks: Task[], date: string): Task[] {
  return tasks.filter((t) => ACTIVE.includes(t.status) && (!t.scheduled_date || t.scheduled_date <= date));
}

/** Ordem padrão: prazo mais próximo, prioridade, foco do dia e duração menor. */
export function defaultRanking(tasks: Task[]): string[] {
  return [...tasks]
    .sort((a, b) => {
      const da = a.due_date ?? "9999-12-31";
      const db = b.due_date ?? "9999-12-31";
      if (da !== db) return da < db ? -1 : 1;
      if (a.priority !== b.priority) return a.priority - b.priority;
      if (a.is_focus !== b.is_focus) return a.is_focus ? -1 : 1;
      return a.duration_min - b.duration_min;
    })
    .map((t) => t.id);
}

function roundUp5(n: number) {
  return Math.ceil(n / 5) * 5;
}

function overlaps(a: Interval, b: Interval) {
  return a[0] < b[1] && b[0] < a[1];
}

/** Primeiro início >= `from` em que cabem `len` minutos sem colidir com `busy`, dentro da janela. */
function firstFit(from: number, len: number, end: number, busy: Interval[]): number | null {
  let start = roundUp5(from);
  const sorted = [...busy].sort((x, y) => x[0] - y[0]);
  for (;;) {
    if (start + len > end) return null;
    const hit = sorted.find((b) => overlaps([start, start + len], b));
    if (!hit) return start;
    start = roundUp5(hit[1]);
  }
}

/**
 * Monta um plano sem sobreposições: respeita a janela disponível, os compromissos fixos,
 * as dependências entre tarefas e o horário atual. O que não couber recebe outro dia sugerido.
 */
export function buildPlan(input: PlanInput): PlanResult {
  const ws = toMin(input.windowStart);
  const we = toMin(input.windowEnd);
  const candidates = planCandidates(input.tasks, input.date);
  const byId = new Map(input.tasks.map((t) => [t.id, t]));
  const candidateIds = new Set(candidates.map((t) => t.id));

  const ranked = [
    ...(input.ranking ?? []).filter((id) => candidateIds.has(id)),
    ...defaultRanking(candidates),
  ].filter((id, i, arr) => arr.indexOf(id) === i);

  const busy: Interval[] = input.events
    .filter((e) => e.date === input.date)
    .map((e) => [toMin(e.start_time), toMin(e.end_time)] as Interval);

  const placedEnd = new Map<string, number>();
  const blocks: PlanBlock[] = [];
  const reasons = new Map<string, string>();
  const floor = Math.max(ws, input.nowMin ?? 0);

  // Várias passadas para que uma tarefa entre depois das dependências dela.
  let pending = ranked;
  for (let pass = 0; pass < ranked.length + 1 && pending.length; pass++) {
    const next: string[] = [];
    for (const id of pending) {
      const task = byId.get(id)!;
      const deps = task.depends_on.filter((d) => byId.has(d) && byId.get(d)!.status !== "done" && byId.get(d)!.status !== "canceled");
      const blockedBy = deps.filter((d) => !placedEnd.has(d));
      if (blockedBy.length) {
        next.push(id);
        reasons.set(id, `Depende de “${byId.get(blockedBy[0])!.title}”`);
        continue;
      }
      const after = Math.max(floor, ...deps.map((d) => placedEnd.get(d)!));
      const start = firstFit(after, task.duration_min, we, busy);
      if (start === null) {
        reasons.set(id, "Não cabe no tempo disponível");
        continue;
      }
      busy.push([start, start + task.duration_min]);
      placedEnd.set(id, start + task.duration_min);
      blocks.push({ task_id: id, start: fromMin(start), end: fromMin(start + task.duration_min) });
      reasons.delete(id);
    }
    if (next.length === pending.length) break;
    pending = next;
  }

  blocks.sort((a, b) => toMin(a.start) - toMin(b.start));
  const placed = new Set(blocks.map((b) => b.task_id));
  const unscheduled: Unscheduled[] = ranked
    .filter((id) => !placed.has(id))
    .map((id) => ({ task_id: id, suggested_date: addDays(input.date, 1), reason: reasons.get(id) ?? "Não cabe no tempo disponível" }));
  const focus = ranked.filter((id) => placed.has(id)).slice(0, 3);
  return { blocks, focus, unscheduled };
}

export interface PlanIssue {
  task_id?: string;
  message: string;
  severity: "error" | "warning";
}

/** Valida blocos editados pelo usuário antes de salvar/aprovar. */
export function validateBlocks(
  blocks: PlanBlock[],
  opts: { date: string; windowStart: string; windowEnd: string; events: PlanInput["events"]; tasks: Task[] },
): PlanIssue[] {
  const issues: PlanIssue[] = [];
  const byId = new Map(opts.tasks.map((t) => [t.id, t]));
  const ws = toMin(opts.windowStart);
  const we = toMin(opts.windowEnd);
  const events = opts.events.filter((e) => e.date === opts.date);
  const seen = new Set<string>();

  for (const b of blocks) {
    const task = byId.get(b.task_id);
    const name = task ? `“${task.title}”` : "Bloco";
    if (!task) {
      issues.push({ task_id: b.task_id, message: "Tarefa inexistente no plano", severity: "error" });
      continue;
    }
    if (seen.has(b.task_id)) issues.push({ task_id: b.task_id, message: `${name} aparece duas vezes`, severity: "error" });
    seen.add(b.task_id);
    if (!isValidTime(b.start) || !isValidTime(b.end) || toMin(b.end) <= toMin(b.start)) {
      issues.push({ task_id: b.task_id, message: `${name} tem horário inválido`, severity: "error" });
      continue;
    }
    const iv: Interval = [toMin(b.start), toMin(b.end)];
    if (iv[0] < ws || iv[1] > we) {
      issues.push({ task_id: b.task_id, message: `${name} fica fora do tempo disponível`, severity: "warning" });
    }
    for (const e of events) {
      if (overlaps(iv, [toMin(e.start_time), toMin(e.end_time)])) {
        issues.push({ task_id: b.task_id, message: `${name} colide com “${e.title}”`, severity: "error" });
      }
    }
    for (const o of blocks) {
      if (o === b || !isValidTime(o.start) || !isValidTime(o.end)) continue;
      if (o.task_id > b.task_id && overlaps(iv, [toMin(o.start), toMin(o.end)])) {
        const other = byId.get(o.task_id)?.title ?? "outro bloco";
        issues.push({ task_id: b.task_id, message: `${name} se sobrepõe a “${other}”`, severity: "error" });
      }
    }
    for (const dep of task.depends_on) {
      const d = byId.get(dep);
      if (!d || d.status === "done" || d.status === "canceled") continue;
      const depBlock = blocks.find((x) => x.task_id === dep);
      if (!depBlock) {
        issues.push({ task_id: b.task_id, message: `${name} depende de “${d.title}”, que não está no plano`, severity: "warning" });
      } else if (isValidTime(depBlock.end) && toMin(depBlock.end) > iv[0]) {
        issues.push({ task_id: b.task_id, message: `${name} começa antes de terminar “${d.title}”`, severity: "error" });
      }
    }
  }
  return issues;
}
