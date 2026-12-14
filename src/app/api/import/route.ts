import * as z from "zod/v4";
import { NextResponse } from "next/server";
import { route, readJson } from "@/lib/server/http";
import { getRepo } from "@/lib/server/repo";
import { syncDelivery } from "@/lib/server/delivery";
import { ImportParseError, parseImport, planImport, projectChanges, type ImportDoc, type TaskIn } from "@/lib/domain/chatgpt-sync";
import type { Task } from "@/lib/types";

const body = z.object({
  text: z.string().min(1, "Cole a resposta do ChatGPT").max(200_000, "Texto grande demais"),
  apply: z.boolean().default(false),
  skip: z.array(z.string().max(20)).max(2000).default([]),
});

/**
 * Importa a resposta do ChatGPT. Sem `apply`, só devolve a prévia (o que será criado, atualizado
 * ou já existe). Com `apply`, refaz a mesma análise no servidor e grava o que não foi desmarcado.
 */
export const POST = route(async (req) => {
  const input = body.parse(await readJson(req));
  const repo = await getRepo();
  const [settings, projects, deliverables, tasks, routines, inbox_items] = await Promise.all([
    repo.getSettings(),
    repo.list("projects"),
    repo.list("deliverables"),
    repo.list("tasks"),
    repo.list("routines"),
    repo.list("inbox_items"),
  ]);

  let doc: ImportDoc;
  try {
    doc = parseImport(input.text);
  } catch (err) {
    if (err instanceof ImportParseError) return NextResponse.json({ error: err.message }, { status: 422 });
    throw err;
  }
  const items = planImport(doc, { settings, projects, deliverables, tasks, routines, inbox_items });
  if (!input.apply) return { items, questions: doc.questions, warnings: doc.warnings };

  const skip = new Set(input.skip);
  const projectIds = new Map<string, string>(); // chave do projeto → id
  for (const it of items) if (it.kind === "project" && it.existingId) projectIds.set(it.key, it.existingId);
  const touched = new Map<string, boolean>(); // projetos com entregas alteradas → ganhou entrega pendente?
  const count = { created: 0, updated: 0 };
  const now = new Date().toISOString();

  const taskRow = (t: TaskIn, project_id: string | null): Partial<Task> => ({
    project_id, title: t.title, description: t.description, priority: t.priority, duration_min: t.duration_min, due_date: t.due_date,
    status: "todo", depends_on: [], scheduled_date: null, scheduled_start: null, is_focus: false, remind: false,
    destination: null, destination_url: null, worked_min: 0,
  });

  for (const it of items) {
    if (skip.has(it.key) || it.action === "exists") continue;
    // Chaves: s · r0 · p0 · p0d1 · p0t2 · lt3 · i0
    const m = it.key.match(/^([prli])(\d+)?(?:([dt])(\d+))?$/);
    if (it.kind === "settings" && doc.hours) {
      await repo.updateSettings(doc.hours);
      count.updated++;
    } else if (it.kind === "routine" && m) {
      const r = doc.routines[Number(m[2])];
      if (it.action === "create") {
        await repo.insert("routines", { ...r, active: true });
        count.created++;
      } else if (it.existingId) {
        await repo.update("routines", it.existingId, { ...r, active: true });
        count.updated++;
      }
    } else if (it.kind === "project" && m) {
      const p = doc.projects[Number(m[2])];
      if (it.action === "create") {
        const created = await repo.insert("projects", {
          name: p.name, goal: p.goal, due_date: p.due_date, stage: p.stage, next_step: p.next_step,
          chatgpt_url: null, claude_url: null, default_destination: "chatgpt", archived: false,
        });
        projectIds.set(it.key, created.id);
        count.created++;
      } else if (it.existingId) {
        const current = projects.find((x) => x.id === it.existingId)!;
        const patch = Object.fromEntries(projectChanges(current, p).map((c) => [c.field, c.value]));
        if (Object.keys(patch).length) {
          await repo.update("projects", it.existingId, patch);
          count.updated++;
        }
      }
    } else if (it.kind === "deliverable" && m) {
      const pKey = `p${m[2]}`;
      const d = doc.projects[Number(m[2])].deliverables[Number(m[4])];
      if (it.action === "complete" && it.existingId) {
        await repo.update("deliverables", it.existingId, { done: true, done_at: now });
        const owner = projectIds.get(pKey);
        if (owner) touched.set(owner, touched.get(owner) ?? false);
        count.updated++;
      } else if (it.action === "create") {
        const projectId = projectIds.get(pKey);
        if (!projectId) continue; // projeto desmarcado
        const position = deliverables.filter((x) => x.project_id === projectId).length + Number(m[4]);
        await repo.insert("deliverables", { project_id: projectId, title: d.title, done: d.done, done_at: d.done ? now : null, position });
        touched.set(projectId, (touched.get(projectId) ?? false) || !d.done);
        count.created++;
      }
    } else if (it.kind === "task") {
      const loose = it.key.startsWith("l");
      const idx = Number(it.key.split("t").pop());
      const pIndex = loose ? -1 : Number(it.key.slice(1, it.key.indexOf("t")));
      const t = loose ? doc.loose_tasks[idx] : doc.projects[pIndex].tasks[idx];
      if (it.action === "complete" && it.existingId) {
        await repo.update("tasks", it.existingId, { status: "done", completed_at: now });
        count.updated++;
      } else if (it.action === "create") {
        const projectId = loose ? null : projectIds.get(`p${pIndex}`);
        if (projectId === undefined) continue; // projeto desmarcado
        await repo.insert("tasks", taskRow(t, projectId));
        count.created++;
      }
    } else if (it.kind === "idea" && m) {
      await repo.insert("inbox_items", { text: doc.ideas[Number(m[2])], status: "open", task_id: null });
      count.created++;
    }
  }
  for (const [projectId, reopened] of touched) await syncDelivery(repo, projectId, reopened);
  return { ok: true, ...count };
});
