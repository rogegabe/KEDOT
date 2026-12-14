"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { TopBar } from "@/components/AppShell";
import { AiBadge, Loadable, Sheet } from "@/components/ui";
import { IconSparkle } from "@/components/Icons";
import { useStore } from "@/lib/client/store";
import { api } from "@/lib/client/api";
import { isActiveProject } from "@/lib/domain/progress";
import type { InboxItem, Snapshot } from "@/lib/types";

interface Suggestion {
  title: string;
  project_id: string | null;
  next_action: string;
  description: string;
  duration_min: number;
  priority: 1 | 2 | 3;
}

export default function CaixaPage() {
  return (
    <>
      <TopBar title="Caixa de entrada" sub="Capture agora, organize depois.">
        <AiBadge />
      </TopBar>
      <Loadable>{(data) => <Inbox data={data} />}</Loadable>
    </>
  );
}

function Inbox({ data }: { data: Snapshot }) {
  const { run, toast } = useStore();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState<{ item: InboxItem | null; text: string; suggestion: Suggestion; ai: boolean; ai_error?: string } | null>(null);
  const open = data.inbox_items.filter((i) => i.status === "open").sort((a, b) => (a.created_at < b.created_at ? 1 : -1));

  async function organize(item: InboxItem | null, value: string) {
    setBusy(true);
    try {
      const r = await api<{ suggestion: Suggestion; ai: boolean; ai_error?: string }>("/api/inbox/suggest", { body: { text: value } });
      setReview({ item, text: value, ...r });
    } catch (err) {
      // Mantém o texto digitado e abre a criação manual.
      toast(err instanceof Error ? `${err.message}. Crie a tarefa manualmente.` : "Erro", "error");
      setReview({ item, text: value, ai: false, suggestion: { title: value.slice(0, 90), project_id: null, next_action: "", description: value, duration_min: 45, priority: 2 } });
    } finally {
      setBusy(false);
    }
  }

  async function capture(e: { preventDefault(): void }, thenOrganize: boolean) {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    setBusy(true);
    const item = await run(() => api<InboxItem>("/api/data/inbox_items", { body: { text: value } }), thenOrganize ? {} : { success: "Ideia capturada" });
    setBusy(false);
    if (!item) return; // o texto continua no campo
    setText("");
    if (thenOrganize) organize(item, value);
  }

  return (
    <>
      <form className="card stack" onSubmit={(e) => capture(e, true)}>
        <label className="sr-only" htmlFor="capture">Nova ideia</label>
        <textarea
          id="capture"
          className="textarea"
          style={{ minHeight: 80, border: 0, padding: 0, boxShadow: "none" }}
          placeholder="Ex.: criar roteiro sobre rompimento falso"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) capture(e, true);
          }}
        />
        <div className="btn-stack inline-desktop">
          <button className="btn btn-primary" disabled={busy || !text.trim()}>
            <IconSparkle className="i" /> {busy ? "Organizando…" : data.ai_available ? "Organizar com IA" : "Organizar"}
          </button>
          <button type="button" className="btn btn-ghost" disabled={busy || !text.trim()} onClick={(e) => capture(e, false)}>
            Só guardar
          </button>
        </div>
        <button
          type="button"
          className="btn btn-text btn-small"
          style={{ alignSelf: "flex-start" }}
          onClick={() => setReview({ item: null, text, ai: false, suggestion: { title: text, project_id: null, next_action: "", description: "", duration_min: 45, priority: 2 } })}
        >
          Criar tarefa manualmente
        </button>
      </form>

      <section className="section">
        <div className="section-head"><h2>Para organizar</h2><span className="small muted">{open.length}</span></div>
        {open.length === 0 ? (
          <p className="card small muted">Caixa vazia. Tudo o que você capturou já virou tarefa.</p>
        ) : (
          <ul className="card list" style={{ padding: "4px 16px" }}>
            {open.map((i) => (
              <li key={i.id} style={{ padding: "12px 0" }}>
                <p style={{ whiteSpace: "pre-wrap", marginBottom: 8 }}>{i.text}</p>
                <div className="row">
                  <button className="btn btn-ghost btn-small" disabled={busy} onClick={() => organize(i, i.text)}>Organizar</button>
                  <button
                    className="btn btn-text btn-small"
                    onClick={() => run(() => api(`/api/data/inbox_items/${i.id}`, { method: "PATCH", body: { status: "discarded" } }), { success: "Ideia descartada" })}
                  >
                    Descartar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {review && <ReviewSheet data={data} review={review} onClose={() => setReview(null)} />}
    </>
  );
}

function ReviewSheet({
  data,
  review,
  onClose,
}: {
  data: Snapshot;
  review: { item: InboxItem | null; text: string; suggestion: Suggestion; ai: boolean; ai_error?: string };
  onClose: () => void;
}) {
  const { run } = useStore();
  const router = useRouter();
  const s = review.suggestion;
  const [f, setF] = useState({
    title: s.title,
    project_id: s.project_id,
    description: [s.next_action && `Próxima ação: ${s.next_action}`, s.description].filter(Boolean).join("\n\n"),
    duration_min: s.duration_min,
    priority: s.priority,
    due_date: null as string | null,
  });
  const [busy, setBusy] = useState(false);

  async function convert(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await run(() => api<{ task: { id: string } }>("/api/inbox/convert", { body: { item_id: review.item?.id ?? null, task: f } }), { success: "Tarefa criada" });
    setBusy(false);
    if (r) {
      onClose();
      router.push(`/tarefa/${r.task.id}`);
    }
  }

  return (
    <Sheet title="Revisar tarefa" onClose={onClose}>
      <form className="stack" onSubmit={convert}>
        {review.text && <p className="small muted" style={{ whiteSpace: "pre-wrap" }}>“{review.text}”</p>}
        {review.ai ? (
          <span className="chip mint" style={{ alignSelf: "flex-start" }}>Sugestão da IA · revise antes de criar</span>
        ) : (
          <p className="notice">{review.ai_error ? `IA indisponível (${review.ai_error}). ` : ""}Preencha os campos e crie a tarefa.</p>
        )}
        <label className="field"><span>Título</span>
          <input className="input" required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </label>
        <label className="field"><span>Projeto</span>
          <select className="select" value={f.project_id ?? ""} onChange={(e) => setF({ ...f, project_id: e.target.value || null })}>
            <option value="">Sem projeto</option>
            {data.projects.filter(isActiveProject).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="field"><span>Próxima ação e detalhes</span>
          <textarea className="textarea" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </label>
        <div className="grid-2">
          <label className="field"><span>Duração (min)</span>
            <input className="input" type="number" inputMode="numeric" min={5} max={600} step={5} value={f.duration_min} onChange={(e) => setF({ ...f, duration_min: Number(e.target.value) })} />
          </label>
          <label className="field"><span>Prioridade</span>
            <select className="select" value={f.priority} onChange={(e) => setF({ ...f, priority: Number(e.target.value) as 1 | 2 | 3 })}>
              <option value={1}>Alta</option><option value={2}>Média</option><option value={3}>Baixa</option>
            </select>
          </label>
        </div>
        <label className="field"><span>Prazo (opcional)</span>
          <input className="input" type="date" value={f.due_date ?? ""} onChange={(e) => setF({ ...f, due_date: e.target.value || null })} />
        </label>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Criando…" : "Criar tarefa"}</button>
      </form>
    </Sheet>
  );
}
