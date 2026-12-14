import "server-only";
import * as z from "zod/v4";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "horário HH:MM");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "data AAAA-MM-DD");
const url = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => v === "" || /^https:\/\//.test(v), "use um link https://")
  .transform((v) => (v === "" ? null : v));
const text = (max: number) => z.string().trim().max(max);

export const projectSchema = z.object({
  name: text(120).min(1, "dê um nome ao projeto"),
  goal: text(2000),
  due_date: date.nullable(),
  stage: text(200),
  next_step: text(500),
  chatgpt_url: url.nullable(),
  claude_url: url.nullable(),
  default_destination: z.enum(["claude", "chatgpt"]),
  archived: z.boolean(),
});
/** delivered vira a data delivered_at no servidor. */
export const projectPatchSchema = projectSchema.partial().extend({ delivered: z.boolean().optional() });

export const deliverableSchema = z.object({
  project_id: z.string().uuid(),
  title: text(200).min(1),
  done: z.boolean(),
  position: z.number().int(),
});

export const taskSchema = z.object({
  project_id: z.string().uuid().nullable(),
  title: text(200).min(1, "dê um título à tarefa"),
  description: text(4000),
  priority: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  duration_min: z.number().int().min(5).max(600),
  due_date: date.nullable(),
  status: z.enum(["todo", "doing", "paused", "done", "canceled"]),
  depends_on: z.array(z.string().uuid()).max(20),
  scheduled_date: date.nullable(),
  scheduled_start: time.nullable(),
  is_focus: z.boolean(),
  remind: z.boolean(),
  destination: z.enum(["claude", "chatgpt"]).nullable(),
  destination_url: url.nullable(),
});

export const eventSchema = z
  .object({ title: text(200).min(1, "dê um nome ao compromisso"), date, start_time: time, end_time: time })
  .refine((e) => e.end_time > e.start_time, "o fim precisa ser depois do início");

const routineFields = {
  title: text(200).min(1, "dê um nome à rotina"),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1, "escolha ao menos um dia").max(7),
  start_time: time,
  end_time: time,
  active: z.boolean(),
};
const routineOrder = (r: { start_time?: string; end_time?: string }) => !r.start_time || !r.end_time || r.end_time > r.start_time;
export const routineSchema = z.object(routineFields).refine(routineOrder, "o fim precisa ser depois do início");
export const routinePatchSchema = z.object(routineFields).partial().refine(routineOrder, "o fim precisa ser depois do início");

export const inboxSchema = z.object({ text: text(4000).min(1), status: z.enum(["open", "converted", "discarded"]) });

export const settingsSchema = z.object({
  timezone: z.string().min(1).max(64),
  plan_time: time,
  close_time: time,
  remind_plan: z.boolean(),
  remind_close: z.boolean(),
  remind_blocks: z.boolean(),
  day_start: time,
  day_end: time,
});

export const planBlockSchema = z.object({ task_id: z.string().uuid(), start: time, end: time });
export const unscheduledSchema = z.object({ task_id: z.string().uuid(), suggested_date: date, reason: z.string().max(300) });

export { time, date };
