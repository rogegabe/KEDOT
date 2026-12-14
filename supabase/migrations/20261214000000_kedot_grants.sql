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
