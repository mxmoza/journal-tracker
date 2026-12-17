-- Aperçu (phase 1) : les chiffres viennent des lignes enregistrées, et seulement des siennes.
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

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'c@test.local'),
  ('00000000-0000-0000-0000-0000000000d1', 'd@test.local');

set role authenticated;

-- Utilisateur D, sans aucune donnée : tout est vide, rien n'est inventé
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
create temp table ov_d as select public.overview('2026-12-17') as j;
select pg_temp.check((select j->'net_worth_cents' = 'null'::jsonb and (j->>'accounts_count')::int = 0 from ov_d), 'compte vide : valeur nette absente, pas 0 $');
select pg_temp.check((select j->'weight' = 'null'::jsonb and j->'evening_checkins' = '[]'::jsonb from ov_d), 'compte vide : ni poids ni bilans');

-- Utilisateur C : mêmes données que le test de packages/core
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
insert into public.accounts (id, user_id, name, type, opening_balance) values
  ('c0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'Chèques', 'chequing', 1000),
  ('c0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c1', 'Épargne', 'savings', 0),
  ('c0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000c1', 'Visa', 'credit', 200);
insert into public.transactions (user_id, account_id, to_account_id, type, amount, date) values
  ('00000000-0000-0000-0000-0000000000c1', 'c0000000-0000-0000-0000-000000000001', null, 'income', 2500.10, '2026-12-01'),
  ('00000000-0000-0000-0000-0000000000c1', 'c0000000-0000-0000-0000-000000000001', null, 'expense', 0.10, '2026-12-02'),
  ('00000000-0000-0000-0000-0000000000c1', 'c0000000-0000-0000-0000-000000000001', null, 'expense', 0.20, '2026-12-02'),
  ('00000000-0000-0000-0000-0000000000c1', 'c0000000-0000-0000-0000-000000000003', null, 'expense', 150, '2026-12-03'),
  ('00000000-0000-0000-0000-0000000000c1', 'c0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002', 'transfer', 500, '2026-12-05'),
  ('00000000-0000-0000-0000-0000000000c1', 'c0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000003', 'transfer', 350, '2026-12-06'),
  ('00000000-0000-0000-0000-0000000000c1', 'c0000000-0000-0000-0000-000000000001', null, 'expense', 99.99, '2027-01-02'),
  ('00000000-0000-0000-0000-0000000000c1', 'c0000000-0000-0000-0000-000000000001', null, 'income', 40, '2026-11-20');
insert into public.checkins (user_id, date, kind, fajr, dhuhr, asr, maghrib, isha, workout_done) values
  ('00000000-0000-0000-0000-0000000000c1', '2026-12-16', 'evening', true, true, true, true, true, true),
  ('00000000-0000-0000-0000-0000000000c1', '2026-12-17', 'evening', true, true, false, true, true, false);
insert into public.checkins (user_id, date, kind, mood) values
  ('00000000-0000-0000-0000-0000000000c1', '2026-12-17', 'morning', 4);
insert into public.tasks (user_id, title, due_date, priority) values
  ('00000000-0000-0000-0000-0000000000c1', 'En retard', '2026-12-15', 1),
  ('00000000-0000-0000-0000-0000000000c1', 'Aujourd’hui', '2026-12-17', 2),
  ('00000000-0000-0000-0000-0000000000c1', 'Plus tard', '2026-12-20', 2);
insert into public.tasks (user_id, title, due_date, done_at) values
  ('00000000-0000-0000-0000-0000000000c1', 'Faite', '2026-12-17', '2026-12-17 10:00');
insert into public.weigh_ins (user_id, date, weight_kg) values
  ('00000000-0000-0000-0000-0000000000c1', '2026-11-10', 82.4),
  ('00000000-0000-0000-0000-0000000000c1', '2026-12-16', 80.9);
insert into public.goals (user_id, title, horizon, deadline, target_value, current_value) values
  ('00000000-0000-0000-0000-0000000000c1', 'Fonds d’urgence', 'short', '2027-03-01', 5000, 1200);

create temp table ov_c as select public.overview('2026-12-31') as j;
select pg_temp.check((select (j->>'net_worth_cents')::bigint = 318980 from ov_c), 'valeur nette exacte (3 189,80 $), transaction future exclue');
select pg_temp.check((select (j->>'month_income_cents')::bigint = 250010 and (j->>'month_expense_cents')::bigint = 15030 from ov_c), 'revenus et dépenses du mois, transferts exclus');

create temp table ov_c17 as select public.overview('2026-12-17') as j;
select pg_temp.check((select j->'checkins_today' = '["evening","morning"]'::jsonb from ov_c17), 'bilans du jour détectés');
select pg_temp.check((select jsonb_array_length(j->'evening_checkins') = 2 from ov_c17), 'bilans du soir récupérés');
select pg_temp.check((select (j->>'tasks_overdue')::int = 1 and (j->>'tasks_due_today')::int = 1 and (j->>'tasks_done_today')::int = 1 from ov_c17), 'tâches : 1 en retard, 1 aujourd’hui, 1 faite');
select pg_temp.check((select jsonb_array_length(j->'tasks_open') = 2 and j->'tasks_open'->0->>'title' = 'En retard' from ov_c17), 'liste des tâches, la plus en retard d’abord');
select pg_temp.check((select (j->'weight'->>'kg')::numeric = 80.9 and (j->'weight_30d_ago'->>'kg')::numeric = 82.4 from ov_c17), 'poids actuel et il y a 30 jours');
select pg_temp.check((select j->'next_goal'->>'title' = 'Fonds d’urgence' and (j->>'goals_active')::int = 1 from ov_c17), 'prochain objectif');

-- La vue des soldes donne les mêmes soldes que packages/core (toutes dates)
select pg_temp.check((select balance_cents = 258981 from public.account_balances where name = 'Chèques'), 'solde chèques via la vue (avec la dépense de janvier)');
select pg_temp.check((select balance_cents = 0 from public.account_balances where name = 'Visa'), 'solde Visa : rien de dû');

-- D ne voit toujours rien de C
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.check((select public.overview('2026-12-17')->'net_worth_cents' = 'null'::jsonb), 'D ne voit pas la valeur nette de C');
select pg_temp.check((select count(*) = 0 from public.account_balances), 'D ne voit pas les soldes de C');

-- Paramètres : fuseau et heures validés
do $$ begin
  update public.profiles set timezone = 'Mars/Olympus' where id = '00000000-0000-0000-0000-0000000000d1';
  raise exception 'ÉCHEC: fuseau invalide accepté';
exception when invalid_parameter_value then raise notice 'ok  fuseau invalide refusé';
end $$;
update public.profiles set timezone = 'America/Vancouver', theme = 'dark', display_name = 'D' where id = '00000000-0000-0000-0000-0000000000d1';
select pg_temp.check((select timezone = 'America/Vancouver' and theme = 'dark' from public.profiles), 'profil mis à jour');
do $$ begin
  update public.notification_prefs set morning_time = '07:10' where user_id = '00000000-0000-0000-0000-0000000000d1';
  raise exception 'ÉCHEC: heure hors quart d’heure acceptée';
exception when check_violation then raise notice 'ok  heure de rappel hors quart d’heure refusée';
end $$;
update public.notification_prefs set morning_time = '06:45', evening_enabled = false;
select pg_temp.check((select morning_time = '06:45' and not evening_enabled from public.notification_prefs), 'préférences de rappel mises à jour');

-- Un visiteur anonyme ne peut pas appeler l'aperçu
reset role;
select set_config('request.jwt.claims', '', false);
set role anon;
do $$ begin
  perform public.overview('2026-12-17');
  raise exception 'ÉCHEC: anonyme a lu l’aperçu';
exception when insufficient_privilege then raise notice 'ok  anonyme ne peut pas lire l’aperçu';
end $$;
reset role;
\echo 'Tests de l’aperçu passés.'
