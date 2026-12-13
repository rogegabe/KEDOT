import { NextResponse } from "next/server";
import { env, pushConfigured } from "@/lib/server/env";
import { runNotificationCron } from "@/lib/server/push";

export const dynamic = "force-dynamic";

/**
 * Agendador de notificações. Chame a cada 5 minutos (Vercel Cron, Supabase pg_cron + pg_net,
 * GitHub Actions ou qualquer cron externo) com o cabeçalho Authorization: Bearer CRON_SECRET.
 */
async function handler(req: Request) {
  const auth = req.headers.get("authorization");
  if (!env.cronSecret || auth !== `Bearer ${env.cronSecret}`) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  }
  if (!pushConfigured()) return NextResponse.json({ error: "Chaves VAPID ausentes" }, { status: 503 });
  try {
    return NextResponse.json(await runNotificationCron());
  } catch (err) {
    console.error("[kedot] cron falhou", err);
    return NextResponse.json({ error: "Falha no agendador" }, { status: 500 });
  }
}

export const GET = handler;
export const POST = handler;
