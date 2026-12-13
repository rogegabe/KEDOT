import type { Checkpoint, Deliverable, Destination, Project, Task } from "../types";

export interface PromptContext {
  project: Project | null;
  task: Task;
  deliverables: Deliverable[];
  checkpoints: Checkpoint[]; // do mais recente para o mais antigo
}

export function latestCheckpoint(checkpoints: Checkpoint[], taskId: string, projectId: string | null): Checkpoint | null {
  const sorted = [...checkpoints].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  return sorted.find((c) => c.task_id === taskId) ?? (projectId ? sorted.find((c) => c.project_id === projectId) ?? null : null);
}

export function resolveDestination(task: Task, project: Project | null): { destination: Destination; url: string | null; inherited: boolean } {
  const destination = task.destination ?? project?.default_destination ?? "chatgpt";
  if (task.destination_url) return { destination, url: task.destination_url, inherited: false };
  const url = destination === "claude" ? project?.claude_url ?? null : project?.chatgpt_url ?? null;
  return { destination, url, inherited: true };
}

export const DESTINATION_LABEL: Record<Destination, string> = { claude: "Claude", chatgpt: "ChatGPT" };

/** Endereços que abrem uma conversa nova e aceitam o prompt pré-preenchido via `?q=`. */
const NEW_CHAT_URL: Record<Destination, string> = { claude: "https://claude.ai/new", chatgpt: "https://chatgpt.com/" };

/**
 * Acima disso o link fica grande demais para alguns servidores e navegadores; aí só copiamos.
 * O parâmetro `q` não é documentado oficialmente pelos dois serviços, então a cópia é sempre feita junto.
 */
export const MAX_PREFILL_URL = 7000;

/** O link cadastrado é de "conversa nova" (e não de uma conversa ou projeto específico)? */
export function isNewChatUrl(url: string): boolean {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (host === "claude.ai") return u.pathname === "/new" || u.pathname === "/";
    if (host === "chatgpt.com" || host === "chat.openai.com") return u.pathname === "/";
    return false;
  } catch {
    return false;
  }
}

/** Acrescenta o prompt como `?q=`; devolve null se o link ficar grande demais. */
export function withPrompt(url: string, prompt: string): string | null {
  const u = new URL(url);
  u.searchParams.set("q", prompt.trim());
  const out = u.toString();
  return out.length <= MAX_PREFILL_URL ? out : null;
}

/** Link de conversa nova já com o prompt, ou null se o prompt for longo demais. */
export function newChatUrl(destination: Destination, prompt: string): string | null {
  return withPrompt(NEW_CHAT_URL[destination], prompt);
}

/**
 * Para onde "Abrir conversa" leva: se o link cadastrado for de conversa nova, já vai com o prompt;
 * conversas e projetos específicos abrem como estão (o prompt segue pela área de transferência).
 */
export function openUrlFor(url: string, prompt: string): { url: string; prefilled: boolean } {
  if (isNewChatUrl(url)) {
    const filled = withPrompt(url, prompt);
    if (filled) return { url: filled, prefilled: true };
  }
  return { url, prefilled: false };
}

/**
 * Prompt base, montado só com os dados da tarefa (sem IA). Também é o ponto de partida
 * que a IA refina quando está disponível.
 */
export function buildBasePrompt(ctx: PromptContext): string {
  const { project, task } = ctx;
  const last = latestCheckpoint(ctx.checkpoints, task.id, task.project_id);
  const delivs = ctx.deliverables.filter((d) => project && d.project_id === project.id);
  const done = delivs.filter((d) => d.done).map((d) => d.title);
  const open = delivs.filter((d) => !d.done).map((d) => d.title);
  const history = [...ctx.checkpoints]
    .filter((c) => c.project_id === task.project_id && c.id !== last?.id)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .slice(0, 2)
    .map((c) => c.summary || c.done_text)
    .filter(Boolean);

  const lines: string[] = [];
  lines.push(`Vamos continuar a tarefa “${task.title}”${project ? ` do projeto ${project.name}` : ""}.`);
  lines.push("");
  lines.push("## Contexto");
  if (project?.goal) lines.push(`- Objetivo do projeto: ${project.goal}`);
  if (project?.stage) lines.push(`- Etapa atual: ${project.stage}`);
  if (task.description) lines.push(`- Sobre a tarefa: ${task.description}`);
  if (delivs.length) lines.push(`- Entregas: ${done.length} de ${delivs.length} concluídas${open.length ? ` (próximas: ${open.slice(0, 3).join("; ")})` : ""}`);
  if (history.length) lines.push(`- Histórico recente: ${history.join(" / ")}`);
  lines.push("");
  lines.push("## O que já foi feito");
  lines.push(last?.done_text ? last.done_text : "Ainda não há ponto de retomada salvo para esta tarefa.");
  lines.push("");
  lines.push("## Próxima ação");
  const next = last?.where_text || last?.pending_text || project?.next_step || task.title;
  lines.push(next);
  if (last?.pending_text && last.pending_text !== next) lines.push(`Pendente: ${last.pending_text}`);
  lines.push("");
  lines.push("## Restrições");
  lines.push(`- Tempo disponível nesta sessão: ${task.duration_min} min.`);
  lines.push("- Responda em português do Brasil.");
  if (task.due_date) lines.push(`- Prazo da tarefa: ${task.due_date.split("-").reverse().join("/")}.`);
  lines.push("");
  lines.push("## Resultado esperado");
  lines.push(`Entregue o que for necessário para avançar “${task.title}” e diga em uma linha onde devo retomar na próxima sessão.`);
  lines.push("");
  lines.push("## Confirme antes de começar");
  lines.push("- Se faltar alguma informação para executar, pergunte antes de supor.");
  return lines.join("\n");
}
