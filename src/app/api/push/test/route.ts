import { route } from "@/lib/server/http";
import { getRepo } from "@/lib/server/repo";
import { HttpError } from "@/lib/server/auth";
import { pushConfigured } from "@/lib/server/env";
import { sendPush } from "@/lib/server/push";

/** Envia uma notificação de teste para todos os dispositivos do usuário. */
export const POST = route(async () => {
  if (!pushConfigured()) throw new HttpError(503, "Notificações não configuradas no servidor (chaves VAPID ausentes)");
  const repo = await getRepo();
  const subs = await repo.list("push_subscriptions");
  if (!subs.length) throw new HttpError(409, "Ative as notificações neste aparelho primeiro");
  let delivered = 0;
  let removed = 0;
  for (const sub of subs) {
    const r = await sendPush(sub, { title: "Kedot.", body: "Notificação de teste. Seu próximo passo começa aqui.", url: "/hoje", tag: "kedot-test" });
    if (r === "ok") delivered++;
    if (r === "gone") {
      await repo.remove("push_subscriptions", sub.id);
      removed++;
    }
  }
  if (!delivered) throw new HttpError(502, removed ? "A assinatura expirou. Ative as notificações de novo." : "Não foi possível entregar a notificação");
  return { delivered, removed };
});
