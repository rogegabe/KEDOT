import { route, readJson } from "@/lib/server/http";
import { getRepo } from "@/lib/server/repo";
import { HttpError } from "@/lib/server/auth";
import { settingsSchema } from "@/lib/server/schemas";
import { isValidTimeZone } from "@/lib/domain/time";

export const PATCH = route(async (req) => {
  const repo = await getRepo();
  const patch = settingsSchema.partial().parse(await readJson(req));
  if (patch.timezone && !isValidTimeZone(patch.timezone)) throw new HttpError(400, "Fuso horário inválido");
  const current = await repo.getSettings();
  const merged = { ...current, ...patch };
  if (merged.day_end <= merged.day_start) throw new HttpError(400, "O fim do dia precisa ser depois do início");
  return repo.updateSettings(patch);
});
