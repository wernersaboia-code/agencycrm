-- Quem pode gravar no bucket `blog`. O editor de posts envia imagem direto do
-- navegador, com a sessão de quem está logado (lib/blog/storage.ts).
--
-- No Supabase qualquer conta logada gravava e apagava ali, inclusive cliente.
-- Aqui só administrador ativo, porque o disco é o da VPS. Os outros buckets não
-- têm política: só a service role do servidor mexe neles.
--
-- Aplicado pelo importar.mjs; pode rodar de novo sem efeito colateral.
create or replace function extensions.eh_admin_do_site() returns boolean
language sql stable security definer set search_path = ''
as $$
    select exists (
        select 1 from public.users
        where id = nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub'
          and role = 'ADMIN' and status = 'ACTIVE'
    )
$$;

drop policy if exists "blog: admin envia" on storage.objects;
create policy "blog: admin envia" on storage.objects for insert to authenticated
    with check (bucket_id = 'blog' and (select extensions.eh_admin_do_site()));

drop policy if exists "blog: admin le" on storage.objects;
create policy "blog: admin le" on storage.objects for select to authenticated
    using (bucket_id = 'blog' and (select extensions.eh_admin_do_site()));
