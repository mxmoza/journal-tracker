-- Test de la sécurité par utilisateur avec deux comptes réels (A et B).
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
set client_min_messages = warning;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local');

create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, false);
end $$;

create or replace function pg_temp.check(ok boolean, label text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'ÉCHEC: %', label; end if;
  raise notice 'ok  %', label;
end $$;
set client_min_messages = notice;

-- Le trigger d'inscription a créé profils et préférences
select pg_temp.check((select count(*) from public.profiles where id in ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b')) = 2, 'profil créé à l''inscription');
select pg_temp.check((select count(*) from public.notification_prefs where user_id in ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b')) = 2, 'préférences créées à l''inscription');

set role authenticated;

-- Utilisateur A saisit des données
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.accounts (id, user_id, name, type, opening_balance)
  values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Chèques A', 'chequing', 1000);
insert into public.transactions (user_id, account_id, type, amount, date, description)
  values ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'expense', 42.50, '2026-12-17', 'Épicerie');
insert into public.checkins (user_id, date, kind, fajr, dhuhr, asr, maghrib, isha, workout_done)
  values ('00000000-0000-0000-0000-00000000000a', '2026-12-17', 'evening', true, true, false, true, true, true);
select pg_temp.check((select prayers_done from public.refresh_daily_stats('2026-12-17')) = 4, 'stats : 4 prières comptées depuis le bilan');
select pg_temp.check((select expense from public.daily_stats where date = '2026-12-17') = 42.50, 'stats : dépense réelle');

-- Utilisateur B ne voit rien de A
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from public.accounts) = 0, 'B ne voit pas les comptes de A');
select pg_temp.check((select count(*) from public.transactions) = 0, 'B ne voit pas les transactions de A');
select pg_temp.check((select count(*) from public.checkins) = 0, 'B ne voit pas les bilans de A');
select pg_temp.check((select count(*) from public.daily_stats) = 0, 'B ne voit pas les stats de A');
select pg_temp.check((select count(*) from public.profiles) = 1, 'B ne voit que son profil');

-- B ne peut ni modifier ni supprimer les lignes de A
update public.accounts set name = 'piraté';
delete from public.transactions;

-- B ne peut pas écrire au nom de A
do $$ begin
  insert into public.accounts (user_id, name, type) values ('00000000-0000-0000-0000-00000000000a', 'faux', 'cash');
  raise exception 'ÉCHEC: B a écrit au nom de A';
exception when insufficient_privilege then raise notice 'ok  B ne peut pas écrire au nom de A';
end $$;

-- B ne peut pas rattacher sa transaction au compte de A
do $$ begin
  insert into public.transactions (user_id, account_id, type, amount, date)
    values ('00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000a', 'expense', 1, '2026-12-17');
  raise exception 'ÉCHEC: B a utilisé le compte de A';
exception when insufficient_privilege then raise notice 'ok  B ne peut pas utiliser le compte de A';
end $$;

-- B ne peut pas créer de connexion bancaire lui-même (réservé au serveur)
do $$ begin
  insert into public.bank_connections (user_id, provider) values ('00000000-0000-0000-0000-00000000000b', 'flinks');
  raise exception 'ÉCHEC: connexion bancaire créée côté client';
exception when insufficient_privilege then raise notice 'ok  connexion bancaire impossible côté client';
end $$;

-- B ne peut pas écrire ses stats à la main
do $$ begin
  insert into public.daily_stats (user_id, date, prayers_done) values ('00000000-0000-0000-0000-00000000000b', '2026-12-17', 5);
  raise exception 'ÉCHEC: stats écrites à la main';
exception when insufficient_privilege then raise notice 'ok  stats non modifiables à la main';
end $$;

-- Un visiteur non connecté ne voit rien et ne peut pas calculer de stats
reset role;
select set_config('request.jwt.claims', '', false);
set role anon;
do $$ begin
  perform count(*) from public.accounts;
  raise exception 'ÉCHEC: anonyme a lu les comptes';
exception when insufficient_privilege then raise notice 'ok  visiteur anonyme : lecture des comptes refusée';
end $$;
do $$ begin
  perform public.refresh_daily_stats('2026-12-17');
  raise exception 'ÉCHEC: anonyme a calculé des stats';
exception when insufficient_privilege then raise notice 'ok  anonyme ne peut pas calculer de stats';
end $$;

-- Les données de A sont intactes
reset role;
select pg_temp.check((select name from public.accounts where id = '10000000-0000-0000-0000-00000000000a') = 'Chèques A', 'compte de A intact');
select pg_temp.check((select count(*) from public.transactions where user_id = '00000000-0000-0000-0000-00000000000a') = 1, 'transaction de A intacte');

-- Doublon importé refusé
do $$ begin
  insert into public.transactions (user_id, account_id, type, amount, date, external_id, source) values
    ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'expense', 5, '2026-12-17', 'ext-1', 'sync'),
    ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'expense', 5, '2026-12-17', 'ext-1', 'sync');
  raise exception 'ÉCHEC: doublon importé accepté';
exception when unique_violation then raise notice 'ok  doublon importé refusé';
end $$;

-- Toutes les tables publiques ont la RLS active
select pg_temp.check(
  (select count(*) from pg_tables t join pg_class c on c.relname = t.tablename and c.relnamespace = 'public'::regnamespace
    where t.schemaname = 'public' and not c.relrowsecurity) = 0,
  'RLS active sur toutes les tables');

\echo 'Tous les tests de sécurité sont passés.'
