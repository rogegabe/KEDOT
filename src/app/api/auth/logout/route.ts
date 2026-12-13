import { NextResponse } from "next/server";
import { supabaseConfigured } from "@/lib/server/env";
import { supabaseForRequest } from "@/lib/server/supabase";
import { LOCAL_SESSION_COOKIE } from "@/lib/server/auth";

export async function POST() {
  if (supabaseConfigured()) {
    const supabase = await supabaseForRequest();
    await supabase.auth.signOut();
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(LOCAL_SESSION_COOKIE);
  return res;
}
