-- Kedot: cole TUDO no SQL Editor do Supabase e clique em Run (uma vez so).
-- Se algo falhar, nada e gravado.
begin;

-- ==== 20261213000000_kedot_init.sql
-- Kedot · esquema inicial
-- Cada tabela pertence a um usuário (user_id = auth.uid()) e é protegida por RLS.

create extension if not exists "pgcrypto";

-- Configurações por usuário ---------------------------------------------------
create table public.settings (
  user_id uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  timezone text not null default 'America/Maceio',
  plan_time text not null default '08:00' check (plan_time ~ '^\d{2}:\d{2}$'),
  close_time text not null default '18:00' check (close_time ~ '^\d{2}:\d{2}$'),
  remind_plan boolean not null default true,
  remind_close boolean not null default true,
  remind_blocks boolean not null default true,
  day_start text not null default '08:00' check (day_start ~ '^\d{2}:\d{2}$'),
  day_end text not null default '18:00' check (day_end ~ '^\d{2}:\d{2}$'),
  updated_at timestamptz not null default now()
);

-- Projetos --------------------------------------------------------------------
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  name text not null check (char_length(name) between 1 and 120),
  goal text not null default '',
  due_date date,
  stage text not null default '',
  next_step text not null default '',
  chatgpt_url text,
  claude_url text,
  default_destination text not null default 'chatgpt' check (default_destination in ('claude', 'chatgpt')),
  archived boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index projects_user_idx on public.projects (user_id);

-- Entregas (base do progresso) ------------------------------------------------
create table public.deliverables (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null,
  done boolean not null default false,
  done_at timestamptz,
  position int not null default 0,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index deliverables_project_idx on public.deliverables (project_id);

-- Tarefas ---------------------------------------------------------------------
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  project_id uuid references public.projects (id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  description text not null default '',
  priority smallint not null default 2 check (priority between 1 and 3), -- 1 alta · 2 média · 3 baixa
  duration_min int not null default 45 check (duration_min between 5 and 600),
  due_date date,
  status text not null default 'todo' check (status in ('todo', 'doing', 'paused', 'done', 'canceled')),
  depends_on uuid[] not null default '{}',
  scheduled_date date,
  scheduled_start text check (scheduled_start is null or scheduled_start ~ '^\d{2}:\d{2}$'),
  is_focus boolean not null default false, -- uma das até 3 prioridades do dia
  remind boolean not null default false,   -- aviso no início do bloco
  destination text check (destination in ('claude', 'chatgpt')), -- null = herda do projeto
  destination_url text,
  started_at timestamptz,
  worked_min int not null default 0,
  completed_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tasks_user_date_idx on public.tasks (user_id, scheduled_date);

-- Compromissos fixos ----------------------------------------------------------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  title text not null,
  date date not null,
  start_time text not null check (start_time ~ '^\d{2}:\d{2}$'),
  end_time text not null check (end_time ~ '^\d{2}:\d{2}$'),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time > start_time)
);
create index events_user_date_idx on public.events (user_id, date);

-- Pontos de retomada (histórico) ----------------------------------------------
create table public.checkpoints (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  project_id uuid references public.projects (id) on delete cascade,
  task_id uuid references public.tasks (id) on delete set null,
  raw_text text not null default '',       -- relato original, preservado
  done_text text not null default '',
  pending_text text not null default '',
  where_text text not null default '',
  summary text not null default '',
  next_prompt text not null default '',
  ai_generated boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index checkpoints_task_idx on public.checkpoints (task_id, created_at desc);
create index checkpoints_project_idx on public.checkpoints (project_id, created_at desc);

-- Planos do dia (rascunho / aprovado) -----------------------------------------
create table public.plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  date date not null,
  status text not null default 'draft' check (status in ('draft', 'approved', 'discarded')),
  window_start text not null,
  window_end text not null,
  blocks jsonb not null default '[]',      -- [{task_id, start, end}]
  focus jsonb not null default '[]',       -- [task_id]
  unscheduled jsonb not null default '[]', -- [{task_id, suggested_date, reason}]
  rationale text not null default '',
  ai_generated boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index plans_user_date_idx on public.plans (user_id, date);

-- Caixa de entrada ------------------------------------------------------------
create table public.inbox_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  text text not null,
  status text not null default 'open' check (status in ('open', 'converted', 'discarded')),
  task_id uuid references public.tasks (id) on delete set null,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Push: assinaturas por dispositivo e registro de envios ----------------------
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.notification_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  dedupe_key text not null,
  kind text not null,
  sent_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);

-- updated_at automático --------------------------------------------------------
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

do $$
declare t text;
begin
  foreach t in array array['settings','projects','deliverables','tasks','events','checkpoints','plans','inbox_items','push_subscriptions']
  loop
    execute format('create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;

-- RLS: cada conta acessa somente as próprias linhas ----------------------------
do $$
declare t text;
begin
  foreach t in array array['settings','projects','deliverables','tasks','events','checkpoints','plans','inbox_items','push_subscriptions','notification_log']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select_own', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t || '_insert_own', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_update_own', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t || '_delete_own', t);
  end loop;
end $$;

-- Referências cruzadas também precisam pertencer ao mesmo usuário.
create or replace function public.assert_same_owner() returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- IFs aninhados: new.<campo> só pode ser lido nas tabelas que têm o campo.
  if tg_table_name in ('deliverables','tasks','checkpoints') then
    if new.project_id is not null and not exists (select 1 from public.projects p where p.id = new.project_id and p.user_id = new.user_id) then
      raise exception 'Projeto não pertence ao usuário';
    end if;
  end if;
  if tg_table_name in ('checkpoints','inbox_items') then
    if new.task_id is not null and not exists (select 1 from public.tasks t where t.id = new.task_id and t.user_id = new.user_id) then
      raise exception 'Tarefa não pertence ao usuário';
    end if;
  end if;
  return new;
end $$;

create trigger deliverables_owner before insert or update on public.deliverables for each row execute function public.assert_same_owner();
create trigger tasks_owner before insert or update on public.tasks for each row execute function public.assert_same_owner();
create trigger checkpoints_owner before insert or update on public.checkpoints for each row execute function public.assert_same_owner();
create trigger inbox_owner before insert or update on public.inbox_items for each row execute function public.assert_same_owner();

-- Cria as configurações padrão ao registrar um usuário.
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.settings (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ==== 20261213010000_kedot_routines.sql
-- Kedot · rotina fixa (compromissos que se repetem em dias da semana)
-- Entra no planejamento como os compromissos fixos de um dia.

create table public.routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  title text not null check (char_length(title) between 1 and 200),
  weekdays smallint[] not null check (cardinality(weekdays) between 1 and 7 and weekdays <@ array[0,1,2,3,4,5,6]::smallint[]), -- 0 = domingo
  start_time text not null check (start_time ~ '^\d{2}:\d{2}$'),
  end_time text not null check (end_time ~ '^\d{2}:\d{2}$'),
  active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time > start_time)
);
create index routines_user_idx on public.routines (user_id);

create trigger routines_touch before update on public.routines for each row execute function public.touch_updated_at();

alter table public.routines enable row level security;
alter table public.routines force row level security;
create policy routines_select_own on public.routines for select to authenticated using (user_id = (select auth.uid()));
create policy routines_insert_own on public.routines for insert to authenticated with check (user_id = (select auth.uid()));
create policy routines_update_own on public.routines for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy routines_delete_own on public.routines for delete to authenticated using (user_id = (select auth.uid()));

-- ==== 20261214000000_kedot_grants.sql
-- Kedot · permissões da API
-- Projetos novos do Supabase podem não expor tabelas automaticamente. Aqui só usuários
-- autenticados (limitados pelo RLS) e o servidor (service_role) recebem acesso; anon não.

grant usage on schema public to authenticated, service_role;

do $$
declare t text;
begin
  foreach t in array array['settings','projects','deliverables','tasks','events','routines','checkpoints','plans','inbox_items','push_subscriptions','notification_log']
  loop
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
  end loop;
end $$;

-- Atualiza a lista de tabelas da API imediatamente.
notify pgrst, 'reload schema';

-- ==== 20261214010000_kedot_delivered.sql
-- Kedot · projetos entregues
-- Marca quando o projeto foi entregue. Pode ser executado mais de uma vez sem problema.

alter table public.projects add column if not exists delivered_at timestamptz;

-- Projetos que já estavam com todas as entregas concluídas passam a constar como entregues.
update public.projects p
set delivered_at = now()
where p.delivered_at is null
  and not p.archived
  and exists (select 1 from public.deliverables d where d.project_id = p.id)
  and not exists (select 1 from public.deliverables d where d.project_id = p.id and not d.done);

notify pgrst, 'reload schema';
commit;
