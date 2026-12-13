import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod/v4";
import { HttpError } from "./auth";

type Handler<C> = (req: Request, ctx: C) => Promise<unknown>;

/** Envolve uma rota: serializa o retorno em JSON e converte erros em respostas legíveis. */
export function route<C = unknown>(fn: Handler<C>) {
  return async (req: Request, ctx: C) => {
    try {
      const result = await fn(req, ctx);
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true });
    } catch (err) {
      if (err instanceof HttpError) return NextResponse.json({ error: err.message }, { status: err.status });
      if (err instanceof ZodError) {
        return NextResponse.json({ error: "Dados inválidos", details: err.issues.map((i) => `${i.path.join(".")}: ${i.message}`) }, { status: 400 });
      }
      console.error("[kedot] erro na rota", err);
      return NextResponse.json({ error: "Erro inesperado. Tente novamente." }, { status: 500 });
    }
  };
}

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, "Corpo da requisição inválido");
  }
}
