"use client";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { TopBar } from "@/components/AppShell";
import { Loadable } from "@/components/ui";
import { IconCopy, IconExternal } from "@/components/Icons";
import { useStore } from "@/lib/client/store";
import { api, ApiError } from "@/lib/client/api";
import { copyAndOpen, copyText } from "@/lib/client/clipboard";
import { buildImportRequestPrompt, buildOverviewPrompt, type ImportItem } from "@/lib/domain/chatgpt-sync";
import { newChatUrl } from "@/lib/domain/prompts";
import { isActiveProject } from "@/lib/domain/progress";
import type { Snapshot } from "@/lib/types";

export default function SincronizarPage() {
  return (
    <>
      <TopBar title="ChatGPT e Kedot" sub="Traga seus projetos e sua rotina do chat, e leve o panorama de volta." />
      <Loadable>{(data) => <Sync data={data} />}</Loadable>
    </>
  );
}

interface Preview {
  items: ImportItem[];
  questions: string[];
  warnings: string[];
}

const ACTION_LABEL: Record<ImportItem["action"], string> = { create: "novo", update: "atualizar", complete: "concluir", exists: "já existe" };
const GROUPS: { kind: ImportItem["kind"]; title: string }[] = [
  { kind: "settings", title: "Horário" },
  { kind: "routine", title: "Rotina fixa" },
  { kind: "project", title: "Projetos" },
  { kind: "idea", title: "Ideias para a caixa de entrada" },
];

function Sync({ data }: { data: Snapshot }) {
  const { today, run, toast } = useStore();
  const [answer, setAnswer] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [parseError, setParseError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ created: number; updated: number } | null>(null);
  const requestRef = useRef<HTMLTextAreaElement>(null);
  const overviewRef = useRef<HTMLTextAreaElement>(null);

  const request = useMemo(
    () => buildImportRequestPrompt({ today, projects: data.projects.filter(isActiveProject), routines: data.routines }),
    [today, data.projects, data.routines],
  );
  const overview = useMemo(() => buildOverviewPrompt({ today, ...data }), [today, data]);
  const hasData = data.projects.some((p) => !p.archived) || data.tasks.length > 0;

  async function send(text: string, el: HTMLTextAreaElement | null) {
    const url = newChatUrl("chatgpt", text);
    const ok = await copyAndOpen(text, url, el);
    if (!url) toast(ok ? "Texto longo para ir no link: copiado. Abra o ChatGPT e cole." : "Não foi possível copiar", ok ? "info" : "error");
    else if (!ok) toast("ChatGPT aberto, mas o texto não foi copiado", "error");
  }

  async function copy(text: string, el: HTMLTextAreaElement | null, label: string) {
    const ok = await copyText(text, el);
    toast(ok ? `${label} copiado` : "Não foi possível copiar. Selecione o texto e copie manualmente.", ok ? "info" : "error");
  }

  async function analyze() {
    setBusy(true);
    setParseError(null);
    setDone(null);
    try {
      const r = await api<Preview>("/api/import", { body: { text: answer } });
      setPreview(r);
      setSkip(new Set());
    } catch (err) {
      setPreview(null);
      setParseError(err instanceof ApiError || err instanceof Error ? err.message : "Não foi possível ler a resposta");
    }
    setBusy(false);
  }

  async function apply() {
    if (!preview) return;
    setBusy(true);
    const r = await run(() => api<{ created: number; updated: number }>("/api/import", { body: { text: answer, apply: true, skip: [...skip] } }), {
      saved: true,
    });
    setBusy(false);
    if (r) {
      setDone(r);
      setPreview(null);
      setAnswer("");
    }
  }

  const keepInInbox = () =>
    run(() => api("/api/data/inbox_items", { body: { text: answer.slice(0, 4000), status: "open" } }), { success: "Texto guardado na caixa de entrada" });

  const actionable = preview?.items.filter((i) => i.action !== "exists") ?? [];
  const selected = actionable.filter((i) => !skip.has(i.key) && !(i.parent && skip.has(i.parent)));
  const toggle = (key: string) =>
    setSkip((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });

  return (
    <>
      <section className="card">
        <div className="row" style={{ marginBottom: 6 }}>
          <span className="chip dark">1</span>
          <h3 style={{ fontSize: 17 }}>Peça o resumo ao ChatGPT</h3>
        </div>
        <p className="small muted">
          O ChatGPT já conhece seus projetos e sua rotina pelas conversas e pela memória. Este pedido faz ele devolver tudo num formato que a Kedot entende.
          {hasData && " Os projetos que já estão aqui vão junto, para ele atualizar em vez de duplicar."}
        </p>
        <details style={{ marginTop: 10 }}>
          <summary className="small" style={{ cursor: "pointer", fontWeight: 600 }}>Ver o pedido</summary>
          <textarea ref={requestRef} className="textarea prompt" readOnly value={request} aria-label="Pedido para o ChatGPT" style={{ marginTop: 8 }} />
        </details>
        <div className="btn-stack" style={{ marginTop: 12 }}>
          <button className="btn btn-primary" onClick={() => send(request, requestRef.current)}>
            <IconExternal className="i" /> Abrir no ChatGPT com o pedido
          </button>
          <button className="btn btn-ghost" onClick={() => copy(request, requestRef.current, "Pedido")}>
            <IconCopy className="i" /> Copiar pedido
          </button>
        </div>
        <p className="tiny muted" style={{ marginTop: 8 }}>
          Dica: abra numa conversa nova, sem modo temporário, para o ChatGPT usar a memória. Se ele perguntar algo, responda e peça o bloco json de novo.
        </p>
      </section>

      <section className="card section">
        <div className="row" style={{ marginBottom: 6 }}>
          <span className="chip dark">2</span>
          <h3 style={{ fontSize: 17 }}>Cole a resposta aqui</h3>
        </div>
        <textarea
          className="textarea"
          rows={7}
          placeholder="Cole aqui a resposta inteira do ChatGPT (o bloco json)"
          value={answer}
          onChange={(e) => {
            setAnswer(e.target.value);
            setPreview(null);
            setParseError(null);
          }}
          aria-label="Resposta do ChatGPT"
        />
        {parseError && (
          <div className="notice warn" role="alert" style={{ marginTop: 10, flexDirection: "column" }}>
            <span>{parseError}</span>
            <button className="btn btn-ghost btn-small" onClick={keepInInbox}>Guardar o texto na caixa de entrada</button>
          </div>
        )}
        <button className="btn btn-dark btn-block" style={{ marginTop: 12 }} onClick={analyze} disabled={busy || !answer.trim()}>
          {busy && !preview ? "Lendo…" : "Ver o que vai entrar"}
        </button>
      </section>

      {done && (
        <section className="section">
          <div className="card" role="status">
            <div className="row">
              <span className="mint-dot" />
              <strong>Kedot atualizada</strong>
            </div>
            <p className="small muted" style={{ marginTop: 6 }}>
              {done.created} {done.created === 1 ? "item novo" : "itens novos"} · {done.updated} {done.updated === 1 ? "atualização" : "atualizações"}.
              Repita quando quiser: o ChatGPT recebe o que já existe e manda só as novidades.
            </p>
            <div className="btn-stack inline-desktop" style={{ marginTop: 12 }}>
              <Link href="/hoje" className="btn btn-primary">Planejar o dia</Link>
              <Link href="/projetos" className="btn btn-ghost">Ver projetos</Link>
            </div>
          </div>
        </section>
      )}

      {preview && (
        <section className="section">
          <div className="section-head">
            <h2>3. Revise antes de importar</h2>
            <span className="small muted">{selected.length} de {actionable.length} marcados</span>
          </div>
          {preview.warnings.length > 0 && (
            <div className="notice" style={{ marginBottom: 10, flexDirection: "column" }}>
              {preview.warnings.map((w) => <span key={w}>{w}</span>)}
            </div>
          )}
          <div className="card stack">
            {GROUPS.map(({ kind, title }) => {
              const rows = preview.items.filter((i) => i.kind === kind);
              if (!rows.length) return null;
              return (
                <div key={kind}>
                  <p className="label" style={{ marginBottom: 4 }}>{title}</p>
                  <ul className="list">
                    {rows.map((it) => (
                      <ItemRow key={it.key} item={it} skip={skip} onToggle={toggle}>
                        {kind === "project" &&
                          preview.items
                            .filter((c) => c.key !== it.key && c.key.match(/^p\d+/)?.[0] === it.key)
                            .map((c) => <ItemRow key={c.key} item={c} skip={skip} onToggle={toggle} nested parentOff={skip.has(it.key) && it.action === "create"} />)}
                      </ItemRow>
                    ))}
                  </ul>
                </div>
              );
            })}
            {preview.items.some((i) => i.key.startsWith("l")) && (
              <div>
                <p className="label" style={{ marginBottom: 4 }}>Tarefas sem projeto</p>
                <ul className="list">
                  {preview.items.filter((i) => i.key.startsWith("l")).map((it) => <ItemRow key={it.key} item={it} skip={skip} onToggle={toggle} />)}
                </ul>
              </div>
            )}
          </div>

          {preview.questions.length > 0 && (
            <div className="card section">
              <p className="label">O ChatGPT ficou com dúvidas</p>
              <ul className="small" style={{ margin: "6px 0 0 18px" }}>
                {preview.questions.map((q) => <li key={q}>{q}</li>)}
              </ul>
              <p className="tiny muted" style={{ marginTop: 6 }}>Responda lá na conversa e peça o bloco json de novo. Importar agora e depois de novo não duplica nada.</p>
            </div>
          )}

          <button className="btn btn-primary btn-block section" onClick={apply} disabled={busy || selected.length === 0}>
            {busy ? "Importando…" : selected.length ? `Importar ${selected.length} ${selected.length === 1 ? "item" : "itens"}` : "Nada novo para importar"}
          </button>
        </section>
      )}

      <section className="section">
        <div className="section-head"><h2>Levar a Kedot para o ChatGPT</h2></div>
        <div className="card">
          <p className="small muted">
            Um panorama de todos os projetos: etapa, progresso, próximo passo, onde parou e tarefas abertas. Cole no começo de uma conversa para o ChatGPT trabalhar com a visão completa.
          </p>
          <details style={{ marginTop: 10 }}>
            <summary className="small" style={{ cursor: "pointer", fontWeight: 600 }}>Ver o panorama</summary>
            <textarea ref={overviewRef} className="textarea prompt" readOnly value={overview} aria-label="Panorama dos projetos" style={{ marginTop: 8 }} />
          </details>
          <div className="btn-stack" style={{ marginTop: 12 }}>
            <button className="btn btn-dark" onClick={() => send(overview, overviewRef.current)} disabled={!hasData}>
              <IconExternal className="i" /> Abrir no ChatGPT com o panorama
            </button>
            <button className="btn btn-ghost" onClick={() => copy(overview, overviewRef.current, "Panorama")} disabled={!hasData}>
              <IconCopy className="i" /> Copiar panorama
            </button>
          </div>
          {!hasData && <p className="tiny muted" style={{ marginTop: 8 }}>Importe ou crie um projeto primeiro.</p>}
        </div>
      </section>
    </>
  );
}

function ItemRow({
  item, skip, onToggle, nested, parentOff, children,
}: {
  item: ImportItem;
  skip: Set<string>;
  onToggle: (key: string) => void;
  nested?: boolean;
  parentOff?: boolean;
  children?: React.ReactNode;
}) {
  const exists = item.action === "exists";
  const off = parentOff || skip.has(item.key);
  return (
    <li style={{ padding: nested ? "6px 0 6px 26px" : "8px 0", borderTop: nested ? "none" : undefined }}>
      <label className="row" style={{ alignItems: "flex-start", gap: 10, cursor: exists ? "default" : "pointer", opacity: exists || off ? 0.55 : 1 }}>
        <input
          type="checkbox"
          checked={!exists && !off}
          disabled={exists || parentOff}
          onChange={() => onToggle(item.key)}
          style={{ marginTop: 3, accentColor: "var(--petroleo)", width: 18, height: 18, flex: "none" }}
          aria-label={`${ACTION_LABEL[item.action]}: ${item.label}`}
        />
        <span className="grow" style={{ minWidth: 0 }}>
          <span style={{ fontWeight: nested ? 400 : 600 }}>{item.label}</span>{" "}
          <span className={`chip ${item.action === "create" ? "mint" : ""}`} style={{ fontSize: 11, padding: "1px 8px" }}>
            {nested ? (item.kind === "deliverable" ? "entrega" : "tarefa") + " · " : ""}{ACTION_LABEL[item.action]}
          </span>
          {item.detail && <span className="tiny muted" style={{ display: "block" }}>{item.detail}</span>}
        </span>
      </label>
      {children && <ul className="list" style={{ marginTop: 2 }}>{children}</ul>}
    </li>
  );
}
