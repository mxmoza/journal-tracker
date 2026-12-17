-- Phase 8 : durcissement des droits, export et suppression de ses données.

-- 1. Droits au plus juste.
-- anon (visiteur non connecté) n'a besoin d'aucune table ni fonction : la connexion passe par le schéma auth.
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
-- TRUNCATE ignore la RLS ; REFERENCES et TRIGGER ne servent à rien côté client.
revoke truncate, references, trigger on all tables in schema public from authenticated;
alter default privileges in schema public revoke truncate, references, trigger on tables from authenticated;
-- Aucune fonction n'est exécutable sans être connecté.
revoke execute on all functions in schema public from anon, public;
alter default privileges in schema public revoke execute on functions from anon, public;

-- 2. Export de toutes ses données (RGPD / Loi 25). Fonction ordinaire : la RLS ne laisse voir que ses lignes.
create or replace function public.export_my_data()
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  uid uuid := auth.uid();
  t text;
  rows jsonb;
  result jsonb := jsonb_build_object('exported_at', now(), 'format', 'lifeos-export-v1');
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select to_jsonb(p) into rows from public.profiles p where p.id = uid;
  result := result || jsonb_build_object('profile', rows);
  for t in
    select c.table_name from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'user_id'
      and c.table_name not in ('daily_stats', 'push_tokens')  -- recalculable / propre à un appareil
    order by 1
  loop
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(x) - ''user_id'' - ''vault_secret_id'' - ''dedupe_hash''), ''[]''::jsonb) from public.%I x where x.user_id = $1', t)
      into rows using uid;
    result := result || jsonb_build_object(t, rows);
  end loop;
  return result;
end $$;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

-- 3. Suppression définitive du compte et de tout ce qui lui appartient (cascade depuis auth.users).
create or replace function public.delete_my_account(p_confirm text)
returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_confirm is distinct from 'SUPPRIMER' then
    raise exception 'confirmation required' using errcode = '22023';
  end if;
  -- Les jetons bancaires vivent dans Vault, hors des tables : les effacer aussi.
  if to_regclass('vault.secrets') is not null then
    execute 'delete from vault.secrets where id in (select vault_secret_id from public.bank_connections where user_id = $1 and vault_secret_id is not null)' using uid;
  end if;
  delete from auth.users where id = uid;
end $$;
revoke execute on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;
