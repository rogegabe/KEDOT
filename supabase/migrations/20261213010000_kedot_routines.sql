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
