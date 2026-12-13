import "server-only";

export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  vapidPublic: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "",
  vapidPrivate: process.env.VAPID_PRIVATE_KEY ?? "",
  vapidSubject: process.env.VAPID_SUBJECT ?? "mailto:kedot@example.com",
  cronSecret: process.env.CRON_SECRET ?? "",
  aiModel: process.env.KEDOT_AI_MODEL ?? "claude-opus-5-5",
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3100",
};

export function supabaseConfigured(): boolean {
  return Boolean(env.supabaseUrl && env.supabaseAnonKey);
}

/**
 * Modo local: sem Supabase configurado, a Kedot guarda tudo em .kedot-local/db.json
 * com um único usuário de desenvolvimento. Nunca é ativado em produção, a menos que
 * KEDOT_LOCAL_MODE=1 seja definido explicitamente.
 */
export function localModeEnabled(): boolean {
  if (supabaseConfigured()) return false;
  return process.env.NODE_ENV !== "production" || process.env.KEDOT_LOCAL_MODE === "1";
}

export function aiConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

export function pushConfigured(): boolean {
  return Boolean(env.vapidPublic && env.vapidPrivate);
}
