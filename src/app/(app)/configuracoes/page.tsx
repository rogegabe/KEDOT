"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { TopBar } from "@/components/AppShell";
import { RoutineEditor } from "@/components/RoutineEditor";
import { Loadable } from "@/components/ui";
import { IconShare } from "@/components/Icons";
import { useStore } from "@/lib/client/store";
import { api } from "@/lib/client/api";
import { upcomingReminders } from "@/lib/domain/reminders";
import { localDate, localTime, formatDateShort } from "@/lib/domain/time";
import type { Settings, Snapshot } from "@/lib/types";

export default function ConfiguracoesPage() {
  return (
    <>
      <TopBar title="Configurações" />
      <Loadable>{(data) => <SettingsView data={data} />}</Loadable>
    </>
  );
}

function SettingsView({ data }: { data: Snapshot }) {
  const { run } = useStore();
  const [s, setS] = useState<Settings>(data.settings);
  const dirty = JSON.stringify(s) !== JSON.stringify(data.settings);
  const zones = useMemo(() => {
    try {
      return (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf("timeZone");
    } catch {
      return ["America/Maceio", "America/Sao_Paulo", "America/Recife", "America/Fortaleza", "America/Manaus", "UTC"];
    }
  }, []);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((x) => ({ ...x, [k]: v }));
  const save = () => {
    const { user_id: _ignored, ...patch } = s;
    void _ignored;
    return run(() => api("/api/settings", { method: "PATCH", body: patch }), { success: "Configurações salvas. Lembretes atualizados." });
  };
  const hasDemo = data.projects.some((p) => p.is_demo);

  return (
    <>
      <section>
        <div className="section-head"><h2>Conta</h2></div>
        <div className="card spread">
          <div className="grow" style={{ minWidth: 0 }}>
            <p style={{ fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis" }}>{data.user_email}</p>
            <p className="tiny muted">{data.mode === "local" ? "Modo local de desenvolvimento" : "Sincronizado entre aparelhos"}</p>
          </div>
          <button
            className="btn btn-ghost btn-small"
            onClick={async () => {
              await fetch("/api/auth/logout", { method: "POST" });
              window.location.href = "/";
            }}
          >
            Sair
          </button>
        </div>
      </section>

      <section className="section">
        <div className="section-head"><h2>ChatGPT</h2></div>
        <div className="card spread">
          <p className="small grow">Traga projetos, tarefas e rotina do ChatGPT, ou leve o panorama de todos os projetos para uma conversa.</p>
          <Link href="/sincronizar" className="btn btn-dark btn-small">Sincronizar</Link>
        </div>
      </section>

      <section className="section">
        <div className="section-head"><h2>Rotina fixa</h2></div>
        <RoutineEditor routines={data.routines} />
      </section>

      <section className="section">
        <div className="section-head"><h2>Dia e lembretes</h2></div>
        <div className="card stack">
          <label className="field"><span>Fuso horário</span>
            <select className="select" value={s.timezone} onChange={(e) => set("timezone", e.target.value)}>
              {!zones.includes(s.timezone) && <option value={s.timezone}>{s.timezone}</option>}
              {zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
            </select>
          </label>
          <div className="grid-2">
            <label className="field"><span>Início do dia</span><input className="input" type="time" value={s.day_start} onChange={(e) => set("day_start", e.target.value)} /></label>
            <label className="field"><span>Fim do dia</span><input className="input" type="time" value={s.day_end} onChange={(e) => set("day_end", e.target.value)} /></label>
          </div>
          <div>
            <label className="switch"><span>Planejar o dia</span><input type="checkbox" checked={s.remind_plan} onChange={(e) => set("remind_plan", e.target.checked)} /></label>
            {s.remind_plan && <input className="input" type="time" aria-label="Horário do aviso de planejamento" value={s.plan_time} onChange={(e) => set("plan_time", e.target.value)} style={{ marginBottom: 8 }} />}
            <label className="switch"><span>Fechar o dia</span><input type="checkbox" checked={s.remind_close} onChange={(e) => set("remind_close", e.target.checked)} /></label>
            {s.remind_close && <input className="input" type="time" aria-label="Horário do aviso de fechamento" value={s.close_time} onChange={(e) => set("close_time", e.target.value)} style={{ marginBottom: 8 }} />}
            <label className="switch">
              <span>Início dos blocos<br /><span className="tiny muted">Só nas tarefas com “Avisar no início do bloco”.</span></span>
              <input type="checkbox" checked={s.remind_blocks} onChange={(e) => set("remind_blocks", e.target.checked)} />
            </label>
          </div>
          <button className="btn btn-primary" onClick={save} disabled={!dirty}>Salvar</button>
        </div>
      </section>

      <Notifications data={data} />

      <section className="section">
        <div className="section-head"><h2>Instalar no iPhone</h2></div>
        <div className="card">
          <ol className="small" style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 8 }}>
            <li>Abra a Kedot no <b>Safari</b>.</li>
            <li>Toque em <b>Compartilhar</b> <IconShare className="i" /> na barra inferior.</li>
            <li>Escolha <b>Adicionar à Tela de Início</b> e confirme em <b>Adicionar</b>.</li>
            <li>Abra a Kedot pelo ícone na Tela de Início e toque em <b>Ativar notificações</b> acima.</li>
          </ol>
          <p className="tiny muted" style={{ marginTop: 10 }}>O iPhone só entrega notificações a apps da Tela de Início (iOS 16.4 ou mais recente).</p>
        </div>
      </section>

      <section className="section">
        <div className="section-head"><h2>Dados demonstrativos</h2></div>
        <div className="card spread">
          <p className="small grow">WELL WIN, ZORRILLA e ELK Capital, com tarefas, entregas e pontos salvos de exemplo.</p>
          {hasDemo ? (
            <button className="btn btn-danger btn-small" onClick={() => run(() => api("/api/demo", { method: "DELETE" }), { success: "Dados demonstrativos removidos" })}>
              Remover
            </button>
          ) : (
            <button className="btn btn-ghost btn-small" onClick={() => run(() => api("/api/demo", { body: {} }), { success: "Dados demonstrativos carregados" })}>
              Carregar
            </button>
          )}
        </div>
      </section>

      <section className="section">
        <div className="section-head"><h2>IA</h2></div>
        <div className="card small">
          {data.ai_available ? (
            <p><span className="mint-dot" /> IA conectada pelo servidor.</p>
          ) : (
            <p className="muted">IA indisponível: os fluxos funcionam no modo manual e o “Continuar com IA” usa o prompt base. Configure <span className="mono">ANTHROPIC_API_KEY</span> no servidor para ativar.</p>
          )}
        </div>
      </section>
    </>
  );
}

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type PushState = "checking" | "unsupported" | "needs-install" | "denied" | "off" | "on" | "no-server";

function Notifications({ data }: { data: Snapshot }) {
  const { run, toast } = useStore();
  const [state, setState] = useState<PushState>("checking");
  const [busy, setBusy] = useState(false);
  const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const upcoming = upcomingReminders(data.settings, data.tasks, data.projects, new Date());

  useEffect(() => {
    (async () => {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
      if (!vapid) return setState("no-server");
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        return setState(ios && !standalone ? "needs-install" : "unsupported");
      }
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, [vapid]);

  async function enable() {
    setBusy(true);
    try {
      // A permissão só é pedida aqui, após o toque no botão.
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapid!) }));
      const ok = await run(() => api("/api/push/subscribe", { body: sub.toJSON() }), { success: "Notificações ativadas neste aparelho" });
      if (ok) setState("on");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Não foi possível ativar", "error");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await run(() => api("/api/push/subscribe", { method: "DELETE", body: { endpoint: sub.endpoint } }), { success: "Notificações desativadas neste aparelho" });
      await sub.unsubscribe();
    }
    setState("off");
    setBusy(false);
  }

  const tz = data.settings.timezone;
  const today = localDate(new Date(), tz);

  return (
    <section className="section">
      <div className="section-head"><h2>Notificações</h2><span className="small muted">{data.push_devices} {data.push_devices === 1 ? "aparelho" : "aparelhos"}</span></div>
      <div className="card stack">
        {state === "checking" && <p className="small muted">Verificando…</p>}
        {state === "no-server" && <p className="notice">O servidor ainda não tem chaves VAPID. Rode <span className="mono">npm run vapid</span> e configure as variáveis.</p>}
        {state === "needs-install" && <p className="notice">No iPhone, adicione a Kedot à Tela de Início e abra pelo ícone para ativar as notificações.</p>}
        {state === "unsupported" && <p className="notice">Este navegador não suporta notificações push.</p>}
        {state === "denied" && <p className="notice warn">As notificações foram bloqueadas. Libere em Ajustes → Notificações → Kedot (ou nas permissões do site).</p>}
        {state === "off" && (
          <button className="btn btn-primary" onClick={enable} disabled={busy}>{busy ? "Ativando…" : "Ativar notificações"}</button>
        )}
        {state === "on" && (
          <>
            <p className="small"><span className="mint-dot" /> Ativas neste aparelho.</p>
            <div className="btn-stack inline-desktop">
              <button className="btn btn-dark" onClick={() => run(() => api("/api/push/test", { body: {} }), { success: "Notificação de teste enviada" })}>
                Enviar notificação de teste
              </button>
              <button className="btn btn-ghost" onClick={disable} disabled={busy}>Desativar neste aparelho</button>
            </div>
          </>
        )}
        <div>
          <p className="label" style={{ marginBottom: 4 }}>Próximos avisos</p>
          {upcoming.length === 0 ? (
            <p className="small muted">Nenhum aviso programado.</p>
          ) : (
            <ul className="list">
              {upcoming.map((r) => (
                <li key={r.key} className="row" style={{ padding: "8px 0" }}>
                  <span className="mono small muted" style={{ width: 92 }}>
                    {localDate(r.at, tz) === today ? "hoje" : formatDateShort(localDate(r.at, tz))} {localTime(r.at, tz)}
                  </span>
                  <span className="small grow">{r.title}<span className="muted"> · {r.body}</span></span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
