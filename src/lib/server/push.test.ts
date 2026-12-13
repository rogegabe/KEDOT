import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PushSubscriptionRow, Settings, Task } from "../types";
import { DEFAULT_SETTINGS } from "../types";

// Banco em memória no lugar do arquivo local.
const db = vi.hoisted(() => ({ current: {} as Record<string, unknown[]> }));
vi.mock("./local-store", () => ({
  readDb: () => db.current,
  mutateDb: <R,>(fn: (d: unknown) => R) => fn(db.current),
  localSettings: (d: { settings: Settings[] }, id: string) => d.settings.find((s) => s.user_id === id),
}));

// Serviço de push simulado: o endpoint decide a resposta.
const sent = vi.hoisted(() => [] as string[]);
vi.mock("web-push", () => {
  const m = {
    setVapidDetails: () => {},
    sendNotification: async (sub: { endpoint: string }, payload: string) => {
      sent.push(`${sub.endpoint} ${JSON.parse(payload).title}`);
      if (sub.endpoint.includes("gone")) throw Object.assign(new Error("Gone"), { statusCode: 410 });
      if (sub.endpoint.includes("flaky")) throw Object.assign(new Error("Server error"), { statusCode: 500 });
      return { statusCode: 201 };
    },
  };
  return { ...m, default: m };
});

process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "pub";
process.env.VAPID_PRIVATE_KEY = "priv";

const { runNotificationCron } = await import("./push");

const U = "u1";
const now = "2026-12-13T00:00:00.000Z";
const settings: Settings = { user_id: U, ...DEFAULT_SETTINGS };
const sub = (id: string, endpoint: string): PushSubscriptionRow => ({
  id, user_id: U, endpoint, p256dh: "k", auth: "a", user_agent: null, created_at: now, updated_at: now,
});
const task = (over: Partial<Task>): Task => ({
  id: "t1", user_id: U, created_at: now, updated_at: now, project_id: null, title: "Gravar aula", description: "", priority: 2,
  duration_min: 45, due_date: null, status: "todo", depends_on: [], scheduled_date: "2026-12-13", scheduled_start: "14:00",
  is_focus: false, remind: true, destination: null, destination_url: null, started_at: null, worked_min: 0, completed_at: null, ...over,
});

function reset(tasks: Task[], subs: PushSubscriptionRow[]) {
  sent.length = 0;
  db.current = { settings: [settings], tasks, projects: [], push_subscriptions: subs, notification_log: [] };
}

const at1403 = new Date("2026-12-13T17:03:00Z"); // 14:03 em Maceió

describe("agendador de notificações", () => {
  beforeEach(() => reset([task({})], [sub("s1", "https://push.example/ok")]));

  it("envia o aviso do bloco com o app fechado", async () => {
    const r = await runNotificationCron(at1403);
    expect(r.sent).toEqual([{ user_id: U, key: "block:t1:2026-12-13:14:00", devices: 1 }]);
    expect(sent).toEqual(["https://push.example/ok 45 min de foco"]);
  });

  it("não duplica em reexecuções", async () => {
    await runNotificationCron(at1403);
    const again = await runNotificationCron(new Date("2026-12-13T17:04:00Z"));
    expect(again.sent).toEqual([]);
    expect(again.skipped_duplicates).toBe(1);
    expect(sent).toHaveLength(1);
  });

  it("cancela o aviso quando a tarefa é concluída ou cancelada", async () => {
    for (const status of ["done", "canceled"] as const) {
      reset([task({ status })], [sub("s1", "https://push.example/ok")]);
      expect((await runNotificationCron(at1403)).sent).toEqual([]);
    }
  });

  it("reagendar move o aviso para o novo horário", async () => {
    reset([task({ scheduled_start: "16:00" })], [sub("s1", "https://push.example/ok")]);
    expect((await runNotificationCron(at1403)).sent).toEqual([]);
    const later = await runNotificationCron(new Date("2026-12-13T19:01:00Z")); // 16:01
    expect(later.sent[0].key).toBe("block:t1:2026-12-13:16:00");
  });

  it("remove assinaturas expiradas e mantém as válidas", async () => {
    reset([task({})], [sub("s1", "https://push.example/ok"), sub("s2", "https://push.example/gone")]);
    const r = await runNotificationCron(at1403);
    expect(r.removed_subscriptions).toBe(1);
    expect((db.current.push_subscriptions as PushSubscriptionRow[]).map((s) => s.id)).toEqual(["s1"]);
    expect(r.sent[0].devices).toBe(1);
  });

  it("libera o aviso para nova tentativa se a entrega falhar", async () => {
    reset([task({})], [sub("s1", "https://push.example/flaky")]);
    await runNotificationCron(at1403);
    expect(db.current.notification_log).toEqual([]);
    const retry = await runNotificationCron(new Date("2026-12-13T17:05:00Z"));
    expect(retry.skipped_duplicates).toBe(0);
  });

  it("envia planejar às 08h e fechar às 18h, e respeita a desativação", async () => {
    reset([], [sub("s1", "https://push.example/ok")]);
    expect((await runNotificationCron(new Date("2026-12-13T11:00:30Z"))).sent[0].key).toBe("plan:2026-12-13:08:00");
    expect((await runNotificationCron(new Date("2026-12-13T21:00:30Z"))).sent[0].key).toBe("close:2026-12-13:18:00");
    db.current.settings = [{ ...settings, remind_plan: false }];
    db.current.notification_log = [];
    expect((await runNotificationCron(new Date("2026-12-13T11:00:30Z"))).sent).toEqual([]);
  });
});
