import { NextResponse } from "next/server";
import { supabaseForRequest } from "@/lib/server/supabase";

/** Retorno do link de confirmação / acesso enviado por e-mail pelo Supabase. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  if (code) {
    const supabase = await supabaseForRequest();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL("/hoje", url.origin));
  }
  return NextResponse.redirect(new URL("/entrar?erro=link", url.origin));
}
