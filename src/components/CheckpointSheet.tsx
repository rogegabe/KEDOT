"use client";
import { useState } from "react";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import { projectOf } from "@/lib/client/selectors";
import type { Snapshot, Task } from "@/lib/types";
import { Sheet } from "./ui";
import { IconSparkle } from "./Icons";

interface Suggestion {
  done_text: string;
  pending_text: string;
  where_text: string;
  summary: string;
  project_update: { stage: string; next_step: string } | null;
  completed_deliverable_ids: string[];
  next_prompt: string;
}

export function CheckpointSheet({ data, tasks, initialTaskId, onClose }: { data: Snapshot; tasks: Task[]; initialTaskId?: string; onClose: () => void }) {
  const { run, toast, showSaved } = useStore();
  const [taskId, setTaskId] = useState(initialTaskId ?? tasks[0]?.id ?? "");
  const [raw, setRaw] = useState("");
  const [fields, setFields] = useState({ done_text: "", pending_text: "", where_text: "" });
  const [review, setReview] = useState<(Suggestion & { ai: boolean; ai_error?: string }) | null>(null);
  const [applyProject, setApplyProject] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const task = tasks.find((t) => t.id === taskId);
  const project = task ? projectOf(data, task) : null;
  const openDeliverables = data.deliverables.filter((d) => project && d.project_id === project.id && !d.done);
  const hasInput = Boolean(raw.trim() || fields.done_text.trim() || fields.where_text.trim());

  async function suggest() {
    if (!task) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ suggestion: Suggestion; ai: boolean; ai_error?: string }>("/api/checkpoints/suggest", {
        body: { task_id: task.id, raw_text: raw, ...fields },
      });
      setReview({ ...r.suggestion, ai: r.ai, ai_error: r.ai_error });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível revisar agora");
    } finally {
      setBusy(false);
    }
  }

  async function apply(s: Suggestion, aiGenerated: boolean) {
    if (!task) return;
    // Sem IA: o próximo passo do projeto acompanha o “onde continuar” que a pessoa escreveu.
    if (!aiGenerated && s.project_update && project && s.where_text.trim() && s.project_update.next_step === project.next_step) {
      s = { ...s, project_update: { ...s.project_update, next_step: s.where_text.trim() } };
    }
    setBusy(true);
    const ok = await run(() =>
      api("/api/checkpoints", {
        body: {
          task_id: task.id,
          raw_text: raw,
          done_text: s.done_text,
          pending_text: s.pending_text,
          where_text: s.where_text,
          summary: s.summary,
          next_prompt: aiGenerated ? s.next_prompt : "",
          ai_generated: aiGenerated,
          project_update: applyProject ? s.project_update : null,
          completed_deliverable_ids: s.completed_deliverable_ids,
        },
      }),
    );
    setBusy(false);
    if (ok) {
      showSaved();
      onClose();
    }
  }

  if (!tasks.length) {
    return (
      <Sheet title="Salvar ponto de retomada" onClose={onClose}>
        <p className="small muted">Crie uma tarefa neste projeto para registrar onde você parou.</p>
      </Sheet>
    );
  }

  if (review) {
    const set = <K extends keyof Suggestion>(k: K, v: Suggestion[K]) => setReview((r) => (r ? { ...r, [k]: v } : r));
    return (
      <Sheet title="Revise antes de salvar" onClose={onClose}>
        <div className="stack">
          {!review.ai && (
            <p className="notice warn">IA indisponível{review.ai_error ? ` (${review.ai_error})` : ""}. Os campos abaixo vieram do seu relato; o prompt é o prompt base.</p>
          )}
          <label className="field"><span>O que foi feito</span>
            <textarea className="textarea" value={review.done_text} onChange={(e) => set("done_text", e.target.value)} />
          </label>
          <label className="field"><span>O que ficou pendente</span>
            <textarea className="textarea" value={review.pending_text} onChange={(e) => set("pending_text", e.target.value)} />
          </label>
          <label className="field"><span>Onde continuar</span>
            <textarea className="textarea" value={review.where_text} onChange={(e) => set("where_text", e.target.value)} />
          </label>
          <label className="field"><span>Resumo para o histórico</span>
            <input className="input" value={review.summary} onChange={(e) => set("summary", e.target.value)} />
          </label>

          {project && review.project_update && (
            <div className="card" style={{ padding: 12 }}>
              <label className="switch" style={{ paddingTop: 0 }}>
                <span className="label">Atualizar o projeto {project.name}</span>
                <input type="checkbox" checked={applyProject} onChange={(e) => setApplyProject(e.target.checked)} />
              </label>
              {applyProject && (
                <div className="stack" style={{ marginTop: 8 }}>
                  <label className="field"><span className="tiny">Etapa atual</span>
                    <input className="input" value={review.project_update.stage} onChange={(e) => set("project_update", { ...review.project_update!, stage: e.target.value })} />
                  </label>
                  <label className="field"><span className="tiny">Próximo passo</span>
                    <input className="input" value={review.project_update.next_step} onChange={(e) => set("project_update", { ...review.project_update!, next_step: e.target.value })} />
                  </label>
                </div>
              )}
            </div>
          )}

          {openDeliverables.length > 0 && (
            <div className="card" style={{ padding: 12 }}>
              <p className="label">Entregas concluídas neste bloco</p>
              {openDeliverables.map((d) => (
                <label className="check" key={d.id}>
                  <input
                    type="checkbox"
                    checked={review.completed_deliverable_ids.includes(d.id)}
                    onChange={(e) =>
                      set("completed_deliverable_ids", e.target.checked ? [...review.completed_deliverable_ids, d.id] : review.completed_deliverable_ids.filter((x) => x !== d.id))
                    }
                  />
                  <span className="small">{d.title}</span>
                </label>
              ))}
            </div>
          )}

          {review.ai ? (
            <label className="field"><span>Prompt para a próxima sessão</span>
              <textarea className="textarea prompt" style={{ minHeight: 200 }} value={review.next_prompt} onChange={(e) => set("next_prompt", e.target.value)} />
            </label>
          ) : (
            <p className="small muted">O prompt da próxima sessão será montado com estes campos em “Continuar com IA”.</p>
          )}
          {raw && (
            <details className="small muted">
              <summary>Relato original (preservado)</summary>
              <p style={{ whiteSpace: "pre-wrap", marginTop: 6 }}>{raw}</p>
            </details>
          )}
          <div className="btn-stack">
            <button className="btn btn-primary" onClick={() => apply(review, review.ai)} disabled={busy}>
              {busy ? "Salvando…" : "Salvar ponto de retomada"}
            </button>
            <button className="btn btn-text" onClick={() => setReview(null)}>Voltar ao relato</button>
          </div>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title="Salvar ponto de retomada" onClose={onClose}>
      <div className="stack">
        {tasks.length > 1 && (
          <label className="field"><span>Tarefa</span>
            <select className="select" value={taskId} onChange={(e) => setTaskId(e.target.value)}>
              {tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
          </label>
        )}
        <label className="field"><span>Escreva ou cole em poucas linhas</span>
          <textarea
            className="textarea"
            style={{ minHeight: 120 }}
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            placeholder="Ex.: Fechei a estrutura da aula. Falta criar um exercício e o gabarito. Parei na parte do reteste."
          />
        </label>
        <details>
          <summary className="small muted" style={{ cursor: "pointer" }}>Prefiro separar em campos</summary>
          <div className="stack" style={{ marginTop: 10 }}>
            <label className="field"><span className="tiny">O que foi feito</span>
              <textarea className="textarea" value={fields.done_text} onChange={(e) => setFields({ ...fields, done_text: e.target.value })} />
            </label>
            <label className="field"><span className="tiny">O que ficou pendente</span>
              <textarea className="textarea" value={fields.pending_text} onChange={(e) => setFields({ ...fields, pending_text: e.target.value })} />
            </label>
            <label className="field"><span className="tiny">Onde parou</span>
              <textarea className="textarea" value={fields.where_text} onChange={(e) => setFields({ ...fields, where_text: e.target.value })} />
            </label>
          </div>
        </details>
        {error && <p className="notice warn" role="alert">{error}. Seu texto foi mantido.</p>}
        <button className="btn btn-primary btn-block" onClick={suggest} disabled={busy || !hasInput}>
          <IconSparkle className="i" /> {busy ? "Organizando…" : data.ai_available ? "Revisar com IA" : "Revisar"}
        </button>
        {error && (
          <button
            className="btn btn-ghost btn-block"
            disabled={busy || !hasInput}
            onClick={() => {
              toast("Salvando sem revisão da IA");
              apply(
                {
                  done_text: fields.done_text || raw, pending_text: fields.pending_text, where_text: fields.where_text,
                  summary: (fields.where_text || raw).slice(0, 200), project_update: null, completed_deliverable_ids: [], next_prompt: "",
                },
                false,
              );
            }}
          >
            Salvar sem revisão
          </button>
        )}
      </div>
    </Sheet>
  );
}
