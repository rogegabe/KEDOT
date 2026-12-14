import "server-only";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DEFAULT_SETTINGS, type Settings, type TableName, type Tables } from "../types";

/** Usuário único do modo local de desenvolvimento. */
export const LOCAL_USER_ID = "00000000-0000-4000-8000-000000000001";
export const LOCAL_USER_EMAIL = "voce@kedot.local";

type Db = { settings: Settings[] } & { [K in TableName]: Tables[K][] };

const DIR = path.join(process.cwd(), ".kedot-local");
const FILE = path.join(DIR, "db.json");

function empty(): Db {
  return {
    settings: [],
    projects: [],
    deliverables: [],
    tasks: [],
    events: [],
    routines: [],
    checkpoints: [],
    plans: [],
    inbox_items: [],
    push_subscriptions: [],
    notification_log: [],
  };
}

export function readDb(): Db {
  if (!existsSync(FILE)) return empty();
  try {
    return { ...empty(), ...(JSON.parse(readFileSync(FILE, "utf8")) as Partial<Db>) };
  } catch {
    return empty();
  }
}

export function writeDb(db: Db) {
  mkdirSync(DIR, { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(db, null, 2));
  renameSync(tmp, FILE);
}

/** Leitura-modificação-escrita síncrona: atômica dentro de um processo Node. */
export function mutateDb<R>(fn: (db: Db) => R): R {
  const db = readDb();
  const result = fn(db);
  writeDb(db);
  return result;
}

export function localSettings(db: Db, userId: string): Settings {
  let s = db.settings.find((x) => x.user_id === userId);
  if (!s) {
    s = { user_id: userId, ...DEFAULT_SETTINGS };
    db.settings.push(s);
  }
  return s;
}

const DEFAULTS: { [K in TableName]?: Partial<Tables[K]> } = {
  projects: { goal: "", stage: "", next_step: "", due_date: null, chatgpt_url: null, claude_url: null, default_destination: "chatgpt", archived: false, delivered_at: null },
  deliverables: { done: false, done_at: null, position: 0 },
  tasks: {
    project_id: null, description: "", priority: 2, duration_min: 45, due_date: null, status: "todo", depends_on: [],
    scheduled_date: null, scheduled_start: null, is_focus: false, remind: false, destination: null, destination_url: null,
    started_at: null, worked_min: 0, completed_at: null,
  },
  checkpoints: { project_id: null, task_id: null, raw_text: "", done_text: "", pending_text: "", where_text: "", summary: "", next_prompt: "", ai_generated: false },
  plans: { status: "draft", blocks: [], focus: [], unscheduled: [], rationale: "", ai_generated: false },
  inbox_items: { status: "open", task_id: null },
  routines: { active: true },
};

export function newRow<T extends TableName>(table: T, userId: string, row: Partial<Tables[T]>): Tables[T] {
  const now = new Date().toISOString();
  return {
    is_demo: false,
    ...(DEFAULTS[table] ?? {}),
    ...row,
    id: (row as { id?: string }).id ?? randomUUID(),
    user_id: userId,
    created_at: now,
    updated_at: now,
  } as unknown as Tables[T];
}
