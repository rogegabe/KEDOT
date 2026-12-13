import * as z from "zod/v4";
import { route, readJson } from "@/lib/server/http";
import { getRepo } from "@/lib/server/repo";

const body = z.object({
  endpoint: z.string().url().max(2000).startsWith("https://", "endpoint de push inválido"),
  keys: z.object({ p256dh: z.string().min(10).max(400), auth: z.string().min(4).max(200) }),
});

/** Registra (ou renova) a assinatura deste dispositivo. */
export const POST = route(async (req) => {
  const sub = body.parse(await readJson(req));
  const repo = await getRepo();
  const userAgent = req.headers.get("user-agent")?.slice(0, 300) ?? null;
  const existing = (await repo.list("push_subscriptions")).find((s) => s.endpoint === sub.endpoint);
  if (existing) {
    return repo.update("push_subscriptions", existing.id, { p256dh: sub.keys.p256dh, auth: sub.keys.auth, user_agent: userAgent });
  }
  return repo.insert("push_subscriptions", { endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, user_agent: userAgent });
});

/** Remove a assinatura deste dispositivo. */
export const DELETE = route(async (req) => {
  const { endpoint } = z.object({ endpoint: z.string() }).parse(await readJson(req));
  const repo = await getRepo();
  for (const s of await repo.list("push_subscriptions")) if (s.endpoint === endpoint) await repo.remove("push_subscriptions", s.id);
  return { ok: true };
});
