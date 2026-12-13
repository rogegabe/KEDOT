"use client";

export interface Issue {
  task_id?: string;
  message: string;
  severity: "error" | "warning";
}

export class ApiError extends Error {
  constructor(message: string, public status: number, public issues: Issue[] = []) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method ?? (opts.body ? "POST" : "GET"),
      headers: opts.body ? { "Content-Type": "application/json" } : undefined,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new ApiError("Sem conexão. Verifique a internet e tente de novo.", 0);
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string; details?: string[]; issues?: Issue[] };
  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined") window.location.href = "/entrar";
    const msg = data.error ?? "Algo deu errado";
    throw new ApiError(data.details?.length ? `${msg}: ${data.details[0]}` : msg, res.status, data.issues ?? []);
  }
  return data as T;
}
