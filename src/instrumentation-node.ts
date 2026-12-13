import { runNotificationCron } from "./lib/server/push";
import { pushConfigured } from "./lib/server/env";

const g = globalThis as { __kedotCron?: NodeJS.Timeout };

if (!pushConfigured()) {
  console.warn("[kedot] agendador interno: chaves VAPID ausentes, nada será enviado");
} else if (!g.__kedotCron) {
  g.__kedotCron = setInterval(async () => {
    try {
      const r = await runNotificationCron();
      if (r.sent.length || r.removed_subscriptions) console.log("[kedot] agendador", JSON.stringify(r));
    } catch (err) {
      console.error("[kedot] agendador falhou", err);
    }
  }, 60_000);
  console.log("[kedot] agendador interno ativo (a cada 60 s)");
}
