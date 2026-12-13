/**
 * Agendador interno opcional (KEDOT_INTERNAL_CRON=1): útil em desenvolvimento e em servidores
 * próprios (Node sempre ligado). Em plataformas serverless, use o cron externo descrito no README.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.KEDOT_INTERNAL_CRON === "1") {
    await import("./instrumentation-node");
  }
}
