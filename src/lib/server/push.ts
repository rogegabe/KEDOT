import "server-only";
import * as webpushModule from "web-push";
import { env, pushConfigured, supabaseConfigured } from "./env";
import { supabaseAdmin } from "./supabase";
import { mutateDb, readDb, localSettings } from "./local-store";
import { dueReminders } from "../domain/reminders";
import type { Project, PushSubscriptionRow, Settings, Task } from "../types";

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

// web-push é CommonJS: conforme o bundler, as funções ficam no namespace ou em `default`.
const webpush = ((webpushModule as unknown as { default?: typeof webpushModule }).default ?? webpushModule) as typeof webpushModule;

let configured = false;
function ensureVapid() {
  if (!pushConfigured()) throw new Error("Chaves VAPID não configuradas");
  if (!configured) {
    webpush.setVapidDetails(env.vapidSubject, env.vapidPublic, env.vapidPrivate);
    configured = true;
  }
}

/** Envia para um dispositivo. Retorna "gone" quando a assinatura expirou e deve ser removida. */
export async function sendPush(sub: Pick<PushSubscriptionRow, "endpoint" | "p256dh" | "auth">, payload: PushPayload): Promise<"ok" | "gone" | "error"> {
  ensureVapid();
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(payload),
      { TTL: 60 * 30, urgency: "high" },
    );
    return "ok";
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) return "gone";
    console.error("[kedot] falha no push", status, (err as Error).message);
    return "error";
  }
}

/** Acesso de serviço usado pelo agendador (todas as contas). */
interface AdminStore {
  users(): Promise<Settings[]>;
  data(userId: string): Promise<{ tasks: Task[]; projects: Project[]; subs: PushSubscriptionRow[] }>;
  /** Registra o envio; retorna false se a chave já existia (evita duplicidade em reexecuções). */
  claim(userId: string, key: string, kind: string): Promise<boolean>;
  release(userId: string, key: string): Promise<void>;
  dropSubscription(id: string): Promise<void>;
}

function supabaseAdminStore(): AdminStore {
  const db = supabaseAdmin();
  return {
    async users() {
      const { data, error } = await db.from("settings").select("*");
      if (error) throw error;
      return (data ?? []) as Settings[];
    },
    async data(userId) {
      const [t, p, s] = await Promise.all([
        db.from("tasks").select("*").eq("user_id", userId).eq("remind", true).not("status", "in", "(done,canceled)"),
        db.from("projects").select("*").eq("user_id", userId),
        db.from("push_subscriptions").select("*").eq("user_id", userId),
      ]);
      for (const r of [t, p, s]) if (r.error) throw r.error;
      return { tasks: (t.data ?? []) as Task[], projects: (p.data ?? []) as Project[], subs: (s.data ?? []) as PushSubscriptionRow[] };
    },
    async claim(userId, key, kind) {
      const { error } = await db.from("notification_log").insert({ user_id: userId, dedupe_key: key, kind });
      if (!error) return true;
      if (error.code === "23505") return false; // violação de unicidade: já enviado
      throw error;
    },
    async release(userId, key) {
      await db.from("notification_log").delete().eq("user_id", userId).eq("dedupe_key", key);
    },
    async dropSubscription(id) {
      await db.from("push_subscriptions").delete().eq("id", id);
    },
  };
}

function localAdminStore(): AdminStore {
  return {
    async users() {
      const db = readDb();
      const ids = new Set([...db.settings.map((s) => s.user_id), ...db.push_subscriptions.map((s) => s.user_id)]);
      return mutateDb((d) => [...ids].map((id) => ({ ...localSettings(d, id) })));
    },
    async data(userId) {
      const db = readDb();
      return {
        tasks: db.tasks.filter((t) => t.user_id === userId),
        projects: db.projects.filter((p) => p.user_id === userId),
        subs: db.push_subscriptions.filter((s) => s.user_id === userId),
      };
    },
    async claim(userId, key, kind) {
      return mutateDb((db) => {
        if (db.notification_log.some((n) => n.user_id === userId && n.dedupe_key === key)) return false;
        db.notification_log.push({ id: crypto.randomUUID(), user_id: userId, dedupe_key: key, kind, sent_at: new Date().toISOString() });
        return true;
      });
    },
    async release(userId, key) {
      mutateDb((db) => {
        db.notification_log = db.notification_log.filter((n) => !(n.user_id === userId && n.dedupe_key === key));
      });
    },
    async dropSubscription(id) {
      mutateDb((db) => {
        db.push_subscriptions = db.push_subscriptions.filter((s) => s.id !== id);
      });
    },
  };
}

export interface CronReport {
  checked_users: number;
  sent: { user_id: string; key: string; devices: number }[];
  skipped_duplicates: number;
  removed_subscriptions: number;
}

/** Executa uma rodada do agendador. Idempotente: pode rodar várias vezes no mesmo minuto. */
export async function runNotificationCron(now = new Date()): Promise<CronReport> {
  const store = supabaseConfigured() ? supabaseAdminStore() : localAdminStore();
  const report: CronReport = { checked_users: 0, sent: [], skipped_duplicates: 0, removed_subscriptions: 0 };
  for (const settings of await store.users()) {
    report.checked_users++;
    const { tasks, projects, subs } = await store.data(settings.user_id);
    if (!subs.length) continue;
    for (const reminder of dueReminders(settings, tasks, projects, now)) {
      if (!(await store.claim(settings.user_id, reminder.key, reminder.kind))) {
        report.skipped_duplicates++;
        continue;
      }
      let delivered = 0;
      let failed = 0;
      for (const sub of [...subs]) {
        const result = await sendPush(sub, { title: reminder.title, body: reminder.body, url: reminder.url, tag: reminder.key });
        if (result === "ok") delivered++;
        if (result === "error") failed++;
        if (result === "gone") {
          await store.dropSubscription(sub.id);
          subs.splice(subs.indexOf(sub), 1);
          report.removed_subscriptions++;
        }
      }
      // Se nenhum dispositivo recebeu por erro temporário, libera a chave para a próxima rodada.
      if (!delivered && failed) await store.release(settings.user_id, reminder.key);
      report.sent.push({ user_id: settings.user_id, key: reminder.key, devices: delivered });
    }
  }
  return report;
}
