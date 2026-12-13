import "server-only";
import { DEFAULT_SETTINGS, type Settings, type TableName, type Tables } from "../types";
import { requireUser, HttpError, type SessionUser } from "./auth";
import { supabaseForRequest } from "./supabase";
import { localSettings, mutateDb, newRow, readDb } from "./local-store";

/**
 * Acesso a dados do usuário autenticado. Duas implementações com o mesmo contrato:
 * Supabase (RLS garante o isolamento por conta) e o arquivo local de desenvolvimento
 * (filtra por user_id em todas as operações).
 */
export interface Repo {
  user: SessionUser;
  list<T extends TableName>(table: T): Promise<Tables[T][]>;
  get<T extends TableName>(table: T, id: string): Promise<Tables[T] | null>;
  insert<T extends TableName>(table: T, row: Partial<Tables[T]>): Promise<Tables[T]>;
  insertMany<T extends TableName>(table: T, rows: Partial<Tables[T]>[]): Promise<Tables[T][]>;
  update<T extends TableName>(table: T, id: string, patch: Partial<Tables[T]>): Promise<Tables[T]>;
  remove(table: TableName, id: string): Promise<void>;
  removeDemo(table: TableName): Promise<void>;
  getSettings(): Promise<Settings>;
  updateSettings(patch: Partial<Settings>): Promise<Settings>;
}

function strip<T extends object>(row: T): T {
  const copy = { ...row } as Record<string, unknown>;
  for (const k of ["user_id", "created_at", "updated_at"]) delete copy[k];
  return copy as T;
}

function supabaseRepo(user: SessionUser): Repo {
  const client = supabaseForRequest();
  const fail = (op: string, error: { message: string } | null) => {
    if (error) throw new HttpError(500, `Falha ao ${op}: ${error.message}`);
  };
  return {
    user,
    async list(table) {
      const { data, error } = await (await client).from(table).select("*").order("created_at", { ascending: true });
      fail("carregar dados", error);
      return (data ?? []) as never;
    },
    async get(table, id) {
      const { data, error } = await (await client).from(table).select("*").eq("id", id).maybeSingle();
      fail("carregar item", error);
      return (data ?? null) as never;
    },
    async insert(table, row) {
      const { data, error } = await (await client).from(table).insert(strip(row as object)).select("*").single();
      fail("salvar", error);
      return data as never;
    },
    async insertMany(table, rows) {
      if (!rows.length) return [];
      const { data, error } = await (await client).from(table).insert(rows.map((r) => strip(r as object))).select("*");
      fail("salvar", error);
      return (data ?? []) as never;
    },
    async update(table, id, patch) {
      const { data, error } = await (await client).from(table).update(strip(patch as object)).eq("id", id).select("*").single();
      fail("atualizar", error);
      return data as never;
    },
    async remove(table, id) {
      const { error } = await (await client).from(table).delete().eq("id", id);
      fail("remover", error);
    },
    async removeDemo(table) {
      const { error } = await (await client).from(table).delete().eq("is_demo", true);
      fail("remover dados demonstrativos", error);
    },
    async getSettings() {
      const c = await client;
      const { data, error } = await c.from("settings").select("*").maybeSingle();
      fail("carregar configurações", error);
      if (data) return data as Settings;
      const { data: created, error: e2 } = await c.from("settings").insert({ ...DEFAULT_SETTINGS }).select("*").single();
      fail("criar configurações", e2);
      return created as Settings;
    },
    async updateSettings(patch) {
      const c = await client;
      await this.getSettings();
      const { data, error } = await c.from("settings").update(strip(patch)).eq("user_id", user.id).select("*").single();
      fail("salvar configurações", error);
      return data as Settings;
    },
  };
}

function localRepo(user: SessionUser): Repo {
  const own = <T extends { user_id: string }>(rows: T[]) => rows.filter((r) => r.user_id === user.id);
  return {
    user,
    async list(table) {
      return own(readDb()[table] as Tables[typeof table][]) as never;
    },
    async get(table, id) {
      return ((readDb()[table] as { id: string; user_id: string }[]).find((r) => r.id === id && r.user_id === user.id) ?? null) as never;
    },
    async insert(table, row) {
      return mutateDb((db) => {
        const created = newRow(table, user.id, row);
        (db[table] as unknown[]).push(created);
        return created;
      });
    },
    async insertMany(table, rows) {
      return mutateDb((db) => {
        const created = rows.map((r) => newRow(table, user.id, r));
        (db[table] as unknown[]).push(...created);
        return created;
      });
    },
    async update(table, id, patch) {
      return mutateDb((db) => {
        const rows = db[table] as unknown as Record<string, unknown>[];
        const i = rows.findIndex((r) => r.id === id && r.user_id === user.id);
        if (i < 0) throw new HttpError(404, "Item não encontrado");
        rows[i] = { ...rows[i], ...strip(patch as object), id, user_id: user.id, updated_at: new Date().toISOString() };
        return rows[i] as never;
      });
    },
    async remove(table, id) {
      mutateDb((db) => {
        (db as Record<string, unknown>)[table] = (db[table] as { id: string; user_id: string }[]).filter(
          (r) => !(r.id === id && r.user_id === user.id),
        );
      });
    },
    async removeDemo(table) {
      mutateDb((db) => {
        (db as Record<string, unknown>)[table] = (db[table] as { is_demo?: boolean; user_id: string }[]).filter(
          (r) => !(r.is_demo && r.user_id === user.id),
        );
      });
    },
    async getSettings() {
      return mutateDb((db) => ({ ...localSettings(db, user.id) }));
    },
    async updateSettings(patch) {
      return mutateDb((db) => {
        const s = localSettings(db, user.id);
        Object.assign(s, strip(patch), { user_id: user.id });
        return { ...s };
      });
    },
  };
}

export async function getRepo(): Promise<Repo> {
  const user = await requireUser();
  return user.mode === "supabase" ? supabaseRepo(user) : localRepo(user);
}
