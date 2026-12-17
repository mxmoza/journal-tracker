-- Audit de sécurité (phase 8) : règles vérifiées sur tout le schéma, pas seulement sur les tables connues.
-- Une table ou une fonction ajoutée plus tard sans protection fait échouer ces tests.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
set client_min_messages = notice;

create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, false);
end $$;
create or replace function pg_temp.check(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'ÉCHEC: %', label; end if;
  raise notice 'ok  %', label;
end $$;
create or replace function pg_temp.fails(sql text, code text default null) returns boolean language plpgsql as $$
begin
  execute sql;
  return false;
exception when others then
  return code is null or sqlstate = code;
end $$;
create or replace function pg_temp.offenders(sql text) returns text language plpgsql as $$
declare r text;
begin
  execute 'select string_agg(x::text, '', '') from (' || sql || ') q(x)' into r;
  return r;
end $$;

-- Règles sur le schéma
select pg_temp.check(pg_temp.offenders($q$
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r','p') and not c.relrowsecurity $q$) is null,
  'RLS activée sur chaque table');
select pg_temp.check(pg_temp.offenders($q$
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not exists (select 1 from pg_policy p where p.polrelid = c.oid) $q$) is null,
  'chaque table a au moins une règle d''accès');
select pg_temp.check(pg_temp.offenders($q$
  select p.polname from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and (0 = any(p.polroles) or (select oid from pg_roles where rolname = 'anon') = any(p.polroles)) $q$) is null,
  'aucune règle d''accès n''ouvre une table aux visiteurs');
select pg_temp.check(pg_temp.offenders($q$
  select p.polname from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and coalesce(pg_get_expr(p.polqual, p.polrelid), '') || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') not like '%auth.uid()%' $q$) is null,
  'chaque règle d''accès filtre sur la personne connectée');
select pg_temp.check(pg_temp.offenders($q$
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'v' and not coalesce('security_invoker=true' = any(c.reloptions), false) $q$) is null,
  'les vues respectent la RLS de qui les lit');
select pg_temp.check(pg_temp.offenders($q$
  select table_name || '.' || privilege_type from information_schema.role_table_grants
  where table_schema = 'public' and grantee = 'anon' $q$) is null,
  'les visiteurs n''ont aucun droit sur les tables');
select pg_temp.check(pg_temp.offenders($q$
  select table_name from information_schema.role_table_grants
  where table_schema = 'public' and grantee = 'authenticated' and privilege_type = 'TRUNCATE' $q$) is null,
  'personne ne peut vider une table (TRUNCATE ignore la RLS)');
select pg_temp.check(pg_temp.offenders($q$
  select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') $q$) is null,
  'les visiteurs ne peuvent appeler aucune fonction');
select pg_temp.check(pg_temp.offenders($q$
  select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef
    and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) x where x like 'search_path=%') $q$) is null,
  'chaque fonction à privilèges fixe son search_path');
select pg_temp.check(pg_temp.offenders($q$
  select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef and p.prorettype <> 'trigger'::regtype
    and has_function_privilege('authenticated', p.oid, 'execute')
    and p.proname not in ('refresh_daily_stats', 'import_health_data', 'delete_my_account')
    and pg_get_functiondef(p.oid) not like '%auth.uid()%' $q$) is null,
  'une fonction à privilèges ouverte aux personnes connectées se limite à auth.uid()');
select pg_temp.check(pg_temp.offenders($q$
  select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('generate_notifications', 'pending_deliveries', 'mark_delivered', 'forget_push_tokens')
    and has_function_privilege('authenticated', p.oid, 'execute') $q$) is null,
  'les fonctions d''envoi restent réservées au serveur');
select pg_temp.check(pg_temp.offenders($q$
  select table_name || '.' || column_name from information_schema.columns
  where table_schema = 'public'
    and column_name ~* '(password|passwd|mot_de_passe|card_number|cvv|cvc|account_number|routing|transit|iban|swift|pin_code|login|username|security_answer|access_token|refresh_token)' $q$) is null,
  'aucune colonne ne peut contenir d''identifiants bancaires');

-- Les visiteurs ne lisent rien, même en essayant
set role anon;
select pg_temp.check(pg_temp.fails('select count(*) from public.transactions', '42501'), 'visiteur : lecture des transactions refusée');
select pg_temp.check(pg_temp.fails('select count(*) from public.profiles', '42501'), 'visiteur : lecture des profils refusée');
select pg_temp.check(pg_temp.fails($$select public.overview('2026-12-17')$$, '42501'), 'visiteur : aperçu refusé');
reset role;

-- Export de ses données
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000b1', 'export@test.local'),
  ('00000000-0000-0000-0000-0000000000b2', 'autre@test.local');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
insert into public.tasks (user_id, title) values ('00000000-0000-0000-0000-0000000000b1', 'Tâche b1');
insert into public.weigh_ins (user_id, date, weight_kg) values ('00000000-0000-0000-0000-0000000000b1', '2026-12-01', 80);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
insert into public.tasks (user_id, title) values ('00000000-0000-0000-0000-0000000000b2', 'Tâche b2');
insert into public.accounts (user_id, name, type) values ('00000000-0000-0000-0000-0000000000b2', 'Compte b2', 'chequing');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
create temp table ex as select public.export_my_data() as d;
select pg_temp.check((select d->'profile'->>'id' from ex) = '00000000-0000-0000-0000-0000000000b1', 'export : son profil');
select pg_temp.check((select jsonb_array_length(d->'tasks') from ex) = 1
  and (select d->'tasks'->0->>'title' from ex) = 'Tâche b1', 'export : ses tâches seulement');
select pg_temp.check((select jsonb_array_length(d->'accounts') from ex) = 0, 'export : rien d''un autre compte');
select pg_temp.check((select (d->'weigh_ins'->0->>'weight_kg')::numeric from ex) = 80, 'export : ses pesées');
select pg_temp.check((select not (d->'tasks'->0 ? 'user_id') from ex), 'export : sans identifiant interne');
select pg_temp.check((select d ? 'notification_prefs' and d ? 'transactions' and d ? 'goals' from ex), 'export : toutes les tables');
select pg_temp.check((select not (d ? 'push_tokens') from ex), 'export : sans jetons d''appareil');

-- Suppression du compte
select pg_temp.check(pg_temp.fails($$select public.delete_my_account('oui')$$, '22023'), 'suppression : confirmation exacte exigée');
select pg_temp.check(pg_temp.fails($$select public.delete_my_account(null)$$, '22023'), 'suppression : confirmation vide refusée');
select public.delete_my_account('SUPPRIMER');
reset role;
select pg_temp.check(not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-0000000000b1'), 'suppression : compte effacé');
create temp table leftovers (t text, n bigint);
do $$
declare t text; n bigint;
begin
  for t in select table_name from information_schema.columns where table_schema = 'public' and column_name = 'user_id'
    and table_name in (select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE')
  loop
    execute format('select count(*) from public.%I where user_id = $1', t) into n using '00000000-0000-0000-0000-0000000000b1'::uuid;
    if n > 0 then insert into leftovers values (t, n); end if;
  end loop;
end $$;
select pg_temp.check(not exists (select 1 from leftovers), 'suppression : plus aucune ligne dans aucune table');
select pg_temp.check(not exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'), 'suppression : profil effacé');
select pg_temp.check((select count(*) from public.tasks where user_id = '00000000-0000-0000-0000-0000000000b2') = 1
  and (select count(*) from public.accounts where user_id = '00000000-0000-0000-0000-0000000000b2') = 1, 'suppression : l''autre compte est intact');
set role anon;
select pg_temp.check(pg_temp.fails($$select public.delete_my_account('SUPPRIMER')$$, '42501'), 'suppression : impossible sans être connecté');
reset role;
