import Image from "next/image";
import { localModeEnabled, supabaseConfigured } from "@/lib/server/env";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Entrar" };

export default async function Entrar({ searchParams }: { searchParams: Promise<{ para?: string; erro?: string }> }) {
  const { para, erro } = await searchParams;
  const mode = supabaseConfigured() ? "supabase" : localModeEnabled() ? "local" : "off";
  const next = para && para.startsWith("/") && !para.startsWith("//") ? para : "/hoje";
  return (
    <div className="public">
      <div className="public-inner" style={{ paddingTop: "calc(env(safe-area-inset-top) + 32px)" }}>
        <Image src="/brand/kedot-logo-transparente.png" alt="Kedot." width={2172} height={724} priority className="logo" style={{ width: "48%" }} />
        <p className="tagline" style={{ fontSize: 18, marginBottom: 20 }}>Seu próximo passo começa aqui.</p>
        <LoginForm mode={mode} next={next} linkError={erro === "link"} />
      </div>
    </div>
  );
}
