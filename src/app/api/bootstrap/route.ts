import { route } from "@/lib/server/http";
import { getRepo } from "@/lib/server/repo";
import { aiConfigured } from "@/lib/server/env";
import type { Snapshot } from "@/lib/types";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const repo = await getRepo();
  const [settings, projects, deliverables, tasks, events, routines, checkpoints, plans, inbox_items, subs] = await Promise.all([
    repo.getSettings(),
    repo.list("projects"),
    repo.list("deliverables"),
    repo.list("tasks"),
    repo.list("events"),
    repo.list("routines"),
    repo.list("checkpoints"),
    repo.list("plans"),
    repo.list("inbox_items"),
    repo.list("push_subscriptions"),
  ]);
  const snapshot: Snapshot = {
    settings,
    projects,
    deliverables,
    tasks,
    events,
    routines,
    checkpoints,
    plans,
    inbox_items,
    push_devices: subs.length,
    ai_available: aiConfigured(),
    mode: repo.user.mode,
    user_email: repo.user.email,
  };
  return snapshot;
});
