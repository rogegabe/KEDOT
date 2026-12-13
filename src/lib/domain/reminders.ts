import type { Project, Settings, Task } from "../types";
import { addDays, localDate, zonedToUtc } from "./time";

export type ReminderKind = "plan" | "close" | "block";

export interface Reminder {
  /** Chave única: inclui o horário, então reagendar gera um novo aviso e o antigo deixa de existir. */
  key: string;
  kind: ReminderKind;
  at: Date;
  title: string;
  body: string;
  url: string;
  task_id?: string;
}

/**
 * Lembretes previstos para as datas indicadas, calculados a partir do estado atual.
 * Como nada é pré-agendado, concluir, cancelar ou reagendar uma tarefa atualiza os avisos
 * automaticamente: o agendador só envia o que ainda constar aqui.
 */
export function remindersFor(settings: Settings, tasks: Task[], projects: Project[], dates: string[]): Reminder[] {
  const out: Reminder[] = [];
  const projectName = new Map(projects.map((p) => [p.id, p.name]));
  for (const date of dates) {
    if (settings.remind_plan) {
      out.push({
        key: `plan:${date}:${settings.plan_time}`,
        kind: "plan",
        at: zonedToUtc(date, settings.plan_time, settings.timezone),
        title: "Planejar o dia",
        body: "Seu plano está pronto para revisão. Veja o que cabe hoje.",
        url: "/hoje",
      });
    }
    if (settings.remind_close) {
      out.push({
        key: `close:${date}:${settings.close_time}`,
        kind: "close",
        at: zonedToUtc(date, settings.close_time, settings.timezone),
        title: "Fechar o dia",
        body: "Registre onde parou para retomar amanhã.",
        url: "/hoje",
      });
    }
    if (settings.remind_blocks) {
      for (const t of tasks) {
        if (!t.remind || t.scheduled_date !== date || !t.scheduled_start) continue;
        if (t.status === "done" || t.status === "canceled") continue;
        const name = t.project_id ? projectName.get(t.project_id) : null;
        out.push({
          key: `block:${t.id}:${date}:${t.scheduled_start}`,
          kind: "block",
          at: zonedToUtc(date, t.scheduled_start, settings.timezone),
          title: name ? `${name} · ${t.duration_min} min` : `${t.duration_min} min de foco`,
          body: `${t.title}. Seu prompt está pronto.`,
          url: `/tarefa/${t.id}`,
          task_id: t.id,
        });
      }
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Janela de tolerância: o agendador pode rodar a cada 5 min e ainda pegar avisos atrasados. */
export const DUE_WINDOW_MS = 15 * 60 * 1000;

export function dueReminders(settings: Settings, tasks: Task[], projects: Project[], now: Date): Reminder[] {
  const today = localDate(now, settings.timezone);
  const dates = [addDays(today, -1), today];
  return remindersFor(settings, tasks, projects, dates).filter(
    (r) => r.at.getTime() <= now.getTime() && now.getTime() - r.at.getTime() <= DUE_WINDOW_MS,
  );
}

export function upcomingReminders(settings: Settings, tasks: Task[], projects: Project[], now: Date, limit = 6): Reminder[] {
  const today = localDate(now, settings.timezone);
  return remindersFor(settings, tasks, projects, [today, addDays(today, 1)])
    .filter((r) => r.at.getTime() > now.getTime())
    .slice(0, limit);
}
