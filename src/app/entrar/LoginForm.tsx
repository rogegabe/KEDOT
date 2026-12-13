"use client";
import { useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

type Mode = "supabase" | "local" | "off";

export function LoginForm({ mode, next, linkError }: { mode: Mode; next: string; linkError: boolean }) {
  const [tab, setTab] = useState<"entrar" | "criar">("entrar");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(linkError ? "O link expirou ou é inválido. Entre de novo." : null);
  const [info, setInfo] = useState<string | null>(null);

  const go = () => window.location.assign(next);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
      if (tab === "entrar") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw new Error(error.message === "Invalid login credentials" ? "E-mail ou senha incorretos" : error.message);
        go();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
        });
        if (error) throw new Error(error.message);
        if (data.session) go();
        else setInfo("Enviamos um link de confirmação para o seu e-mail. Abra-o neste aparelho para entrar.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível entrar");
    } finally {
      setBusy(false);
    }
  }

  async function local() {
    setBusy(true);
    const res = await fetch("/api/auth/local", { method: "POST" });
    if (res.ok) go();
    else {
      setBusy(false);
      setError("Modo local indisponível");
    }
  }

  if (mode === "off") {
    return (
      <div className="auth-card">
        <h3>Autenticação não configurada</h3>
        <p className="small muted" style={{ marginTop: 6 }}>
          Defina NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY no servidor para ativar o login.
        </p>
      </div>
    );
  }

  if (mode === "local") {
    return (
      <div className="auth-card stack">
        <h3>Modo local de desenvolvimento</h3>
        <p className="small muted">
          O Supabase ainda não foi configurado. Seus dados ficam em <span className="mono">.kedot-local/db.json</span> nesta máquina.
        </p>
        {error && <p className="form-error">{error}</p>}
        <button className="btn btn-primary btn-block" onClick={local} disabled={busy}>
          {busy ? "Entrando…" : "Entrar na Kedot"}
        </button>
      </div>
    );
  }

  return (
    <form className="auth-card stack" onSubmit={submit}>
      <div className="row" role="tablist" style={{ gap: 4 }}>
        {(["entrar", "criar"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            className={`btn btn-small ${tab === t ? "btn-dark" : "btn-text"}`}
            onClick={() => setTab(t)}
          >
            {t === "entrar" ? "Entrar" : "Criar conta"}
          </button>
        ))}
      </div>
      <label className="field">
        <span>E-mail</span>
        <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="field">
        <span>Senha</span>
        <input
          className="input"
          type="password"
          autoComplete={tab === "entrar" ? "current-password" : "new-password"}
          minLength={8}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      {info && <p className="notice">{info}</p>}
      <button className="btn btn-primary btn-block" disabled={busy}>
        {busy ? "Aguarde…" : tab === "entrar" ? "Entrar na Kedot" : "Criar conta"}
      </button>
    </form>
  );
}
