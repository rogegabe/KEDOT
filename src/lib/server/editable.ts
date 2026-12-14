import "server-only";
import type * as z from "zod/v4";
import type { TableName } from "../types";
import { HttpError } from "./auth";
import type { Repo } from "./repo";
import { deliverableSchema, eventSchema, inboxSchema, projectPatchSchema, projectSchema, routinePatchSchema, routineSchema, taskSchema } from "./schemas";

interface Spec {
  table: TableName;
  create: z.ZodType;
  update: z.ZodType;
  defaults: Record<string, unknown>;
}

const SPECS: Record<string, Spec> = {
  projects: {
    table: "projects",
    create: projectSchema,
    update: projectPatchSchema,
    defaults: { goal: "", due_date: null, stage: "", next_step: "", chatgpt_url: null, claude_url: null, default_destination: "chatgpt", archived: false },
  },
  deliverables: { table: "deliverables", create: deliverableSchema, update: deliverableSchema.partial(), defaults: { done: false, position: 0 } },
  tasks: {
    table: "tasks",
    create: taskSchema,
    update: taskSchema.partial(),
    defaults: {
      project_id: null, description: "", priority: 2, duration_min: 45, due_date: null, status: "todo", depends_on: [],
      scheduled_date: null, scheduled_start: null, is_focus: false, remind: false, destination: null, destination_url: null,
    },
  },
  events: { table: "events", create: eventSchema, update: eventSchema, defaults: {} },
  routines: { table: "routines", create: routineSchema, update: routinePatchSchema, defaults: { active: true } },
  inbox_items: { table: "inbox_items", create: inboxSchema, update: inboxSchema.partial(), defaults: { status: "open" } },
};

export function editable(table: string): Spec {
  const spec = SPECS[table];
  if (!spec) throw new HttpError(404, "Tabela desconhecida");
  return spec;
}

/** Garante que projetos e dependências referenciados pertencem ao usuário atual. */
export async function ownsReferences(repo: Repo, row: Record<string, unknown>) {
  if (typeof row.project_id === "string" && !(await repo.get("projects", row.project_id))) {
    throw new HttpError(400, "Projeto não encontrado");
  }
  if (Array.isArray(row.depends_on)) {
    for (const id of row.depends_on as string[]) {
      if (!(await repo.get("tasks", id))) throw new HttpError(400, "Dependência não encontrada");
    }
  }
}
