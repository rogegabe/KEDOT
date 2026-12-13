"use client";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import type { Task } from "@/lib/types";
import { IconCheck, IconPause, IconPlay } from "./Icons";

/** Iniciar, pausar e concluir. `tone="dark"` para uso sobre o fundo azul-petróleo. */
export function TaskActions({ task, tone = "light" }: { task: Task; tone?: "light" | "dark" }) {
  const { run } = useStore();
  const act = (action: string, success: string) =>
    run(() => api(`/api/tasks/${task.id}/action`, { body: { action } }), { success });
  const ghost = "btn btn-ghost btn-small";

  if (task.status === "done") {
    return (
      <button className={ghost} onClick={() => act("reopen", "Tarefa reaberta")}>
        Reabrir
      </button>
    );
  }
  if (task.status === "canceled") return null;
  return (
    <div className="row wrap" data-tone={tone}>
      {task.status === "doing" ? (
        <button className={ghost} onClick={() => act("pause", "Tarefa pausada")}>
          <IconPause className="i" /> Pausar
        </button>
      ) : (
        <button className={ghost} onClick={() => act("start", "Bloco iniciado")}>
          <IconPlay className="i" /> {task.status === "paused" ? "Retomar" : "Iniciar"}
        </button>
      )}
      <button className={ghost} onClick={() => act("complete", "Tarefa concluída")}>
        <IconCheck className="i" /> Concluir
      </button>
    </div>
  );
}
