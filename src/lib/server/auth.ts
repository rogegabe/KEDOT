import "server-only";
import { cookies } from "next/headers";
import { localModeEnabled, supabaseConfigured } from "./env";
import { supabaseForRequest } from "./supabase";
import { LOCAL_USER_EMAIL, LOCAL_USER_ID } from "./local-store";

export const LOCAL_SESSION_COOKIE = "kedot_local_session";

export interface SessionUser {
  id: string;
  email: string | null;
  mode: "supabase" | "local";
}

export async function getSessionUser(): Promise<SessionUser | null> {
  if (supabaseConfigured()) {
    const supabase = await supabaseForRequest();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return null;
    return { id: data.user.id, email: data.user.email ?? null, mode: "supabase" };
  }
  if (localModeEnabled()) {
    const store = await cookies();
    if (store.get(LOCAL_SESSION_COOKIE)?.value === "1") {
      return { id: LOCAL_USER_ID, email: LOCAL_USER_EMAIL, mode: "local" };
    }
  }
  return null;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new HttpError(401, "Sessão expirada. Entre novamente.");
  return user;
}
