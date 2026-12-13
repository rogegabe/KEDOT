import { NextResponse } from "next/server";
import { localModeEnabled } from "@/lib/server/env";
import { LOCAL_SESSION_COOKIE } from "@/lib/server/auth";

/** Entrada do modo local de desenvolvimento (somente sem Supabase e fora de produção). */
export async function POST() {
  if (!localModeEnabled()) return NextResponse.json({ error: "Modo local desativado" }, { status: 404 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(LOCAL_SESSION_COOKIE, "1", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return res;
}
