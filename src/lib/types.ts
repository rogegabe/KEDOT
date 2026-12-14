// Tipos de domínio da Kedot. Espelham as tabelas em supabase/migrations.

export type Destination = "claude" | "chatgpt";
export type TaskStatus = "todo" | "doing" | "paused" | "done" | "canceled";

export interface Settings {
  user_id: string;
  timezone: string;
  plan_time: string;
  close_time: string;
  remind_plan: boolean;
  remind_close: boolean;
  remind_blocks: boolean;
  day_start: string;
  day_end: string;
}

interface Owned {
  id: string;
  user_id: string;
  created_at: string;
  updated_at: string;
  is_demo?: boolean;
}

export interface Project extends Owned {
  name: string;
  goal: string;
  due_date: string | null;
  stage: string;
  next_step: string;
  chatgpt_url: string | null;
  claude_url: string | null;
  default_destination: Destination;
  archived: boolean;
  /** Quando o projeto foi entregue; vazio enquanto está em andamento. */
  delivered_at: string | null;
}

export interface Deliverable extends Owned {
  project_id: string;
  title: string;
  done: boolean;
  done_at: string | null;
  position: number;
}

export interface Task extends Owned {
  project_id: string | null;
  title: string;
  description: string;
  priority: 1 | 2 | 3;
  duration_min: number;
  due_date: string | null;
  status: TaskStatus;
  depends_on: string[];
  scheduled_date: string | null;
  scheduled_start: string | null;
  is_focus: boolean;
  remind: boolean;
  destination: Destination | null;
  destination_url: string | null;
  started_at: string | null;
  worked_min: number;
  completed_at: string | null;
}

export interface CalendarEvent extends Owned {
  title: string;
  date: string;
  start_time: string;
  end_time: string;
}

/** Compromisso que se repete nos dias da semana indicados (0 = domingo). */
export interface Routine extends Owned {
  title: string;
  weekdays: number[];
  start_time: string;
  end_time: string;
  active: boolean;
}

export interface Checkpoint extends Owned {
  project_id: string | null;
  task_id: string | null;
  raw_text: string;
  done_text: string;
  pending_text: string;
  where_text: string;
  summary: string;
  next_prompt: string;
  ai_generated: boolean;
}

export interface PlanBlock {
  task_id: string;
  start: string;
  end: string;
}

export interface Unscheduled {
  task_id: string;
  suggested_date: string;
  reason: string;
}

export interface Plan extends Owned {
  date: string;
  status: "draft" | "approved" | "discarded";
  window_start: string;
  window_end: string;
  blocks: PlanBlock[];
  focus: string[];
  unscheduled: Unscheduled[];
  rationale: string;
  ai_generated: boolean;
}

export interface InboxItem extends Owned {
  text: string;
  status: "open" | "converted" | "discarded";
  task_id: string | null;
}

export interface PushSubscriptionRow extends Owned {
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string | null;
}

export interface NotificationLogRow {
  id: string;
  user_id: string;
  dedupe_key: string;
  kind: string;
  sent_at: string;
}

export interface Tables {
  projects: Project;
  deliverables: Deliverable;
  tasks: Task;
  events: CalendarEvent;
  routines: Routine;
  checkpoints: Checkpoint;
  plans: Plan;
  inbox_items: InboxItem;
  push_subscriptions: PushSubscriptionRow;
  notification_log: NotificationLogRow;
}
export type TableName = keyof Tables;

/** Tudo o que a interface precisa para renderizar. */
export interface Snapshot {
  settings: Settings;
  projects: Project[];
  deliverables: Deliverable[];
  tasks: Task[];
  events: CalendarEvent[];
  routines: Routine[];
  checkpoints: Checkpoint[];
  plans: Plan[];
  inbox_items: InboxItem[];
  push_devices: number;
  ai_available: boolean;
  mode: "supabase" | "local";
  user_email: string | null;
}

export const DEFAULT_SETTINGS: Omit<Settings, "user_id"> = {
  timezone: "America/Maceio",
  plan_time: "08:00",
  close_time: "18:00",
  remind_plan: true,
  remind_close: true,
  remind_blocks: true,
  day_start: "08:00",
  day_end: "18:00",
};
