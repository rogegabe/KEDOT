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