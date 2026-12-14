import { route, readJson } from "@/lib/server/http";
import { getRepo } from "@/lib/server/repo";
import { HttpError } from "@/lib/server/auth";
import { editable, ownsReferences } from "@/lib/server/editable";
import { syncDelivery } from "@/lib/server/delivery";

type Ctx = { params: Promise<{ table: string }> };

/** Cria um item (projeto, entrega, tarefa, compromisso ou ideia). */
export const POST = route<Ctx>(async (req, { params }) => {
  const { table } = await params;
  const spec = editable(table);
  const repo = await getRepo();
  const body = await readJson(req);
  const row = spec.create.parse({ ...spec.defaults, ...body }) as Record<string, unknown>;
  await ownsReferences(repo, row);
  if (table === "deliverables" && row.done) row.done_at = new Date().toISOString();
  if (!spec.table) throw new HttpError(404, "Tabela desconhecida");
  const created = await repo.insert(spec.table, row);
  // Uma entrega nova e pendente traz de volta um projeto já entregue.
  if (table === "deliverables" && !row.done) await syncDelivery(repo, row.project_id as string, true);
  return created;
});
