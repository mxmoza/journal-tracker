-- Analytique (phase 5) : chiffres tirés des vraies données, rien d’inventé.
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

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d5', 'an@test.local'),
  ('00000000-0000-0000-0000-0000000000d6', 'ao@test.local');

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d5');

-- Vide : aucune série, aucune série en cours, pas de date de départ
select pg_temp.check((select jsonb_array_length(j->'series') = 0 and j->>'first_date' is null
  and (j->'streaks'->>'prayers')::int = 0 and jsonb_array_length(j->'categories') = 0
  from (select public.analytics('2026-12-17', 30) j) x), 'vide : rien d’inventé');
select pg_temp.check(pg_temp.fails($$select public.analytics('2026-12-17', 14)$$, '22023'), 'période inconnue refusée');
select pg_temp.check(pg_temp.fails($$select public.analytics('2025-01-01', 7)$$, '22023'), 'date du jour hors plage refusée');

-- Données : 3 soirs (15, 16, 17), 5 prières les deux derniers, séance le 16, un matin, une tâche, des dépenses
insert into public.habits (id, user_id, name, slot) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000d5', 'Lecture', 'evening');
select public.save_checkin('evening', '2026-12-15', '{"fajr":true,"dhuhr":true,"asr":false,"maghrib":true,"isha":true,"quran_minutes":10}',
  '{"work_hours":6,"food_quality":2,"sleep_prep":false}', '{"c1000000-0000-0000-0000-000000000001":1}');
select public.save_checkin('evening', '2026-12-16', '{"fajr":true,"dhuhr":true,"asr":true,"maghrib":true,"isha":true,"water_ml":2500}', '{}', '{}');
select public.save_checkin('evening', '2026-12-17', '{"fajr":true,"dhuhr":true,"asr":true,"maghrib":true,"isha":true,"workout_done":true}', '{}',
  '{"c1000000-0000-0000-0000-000000000001":1}');
select public.save_checkin('morning', '2026-12-17', '{"mood":4,"sleep_hours":7.5}', '{}', '{}');
select public.save_workout(null, '2026-12-16', 'cardio', 40, null, null, null, '[]'::jsonb);
insert into public.tasks (user_id, title, due_date) values ('00000000-0000-0000-0000-0000000000d5', 'Courriel', '2026-12-17');
select public.complete_task(id, '2026-12-17') from public.tasks where title = 'Courriel';
insert into public.accounts (id, user_id, name, type) values ('c1000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d5', 'Chèques', 'chequing');
insert into public.transactions (user_id, account_id, date, type, amount, category_id) values
  ('00000000-0000-0000-0000-0000000000d5', 'c1000000-0000-0000-0000-0000000000a1', '2026-12-10', 'expense', 42.50,
    (select id from public.categories where name = 'Épicerie' and kind = 'expense')),
  ('00000000-0000-0000-0000-0000000000d5', 'c1000000-0000-0000-0000-0000000000a1', '2026-11-01', 'expense', 30,
    (select id from public.categories where name = 'Épicerie' and kind = 'expense')),
  ('00000000-0000-0000-0000-0000000000d5', 'c1000000-0000-0000-0000-0000000000a1', '2026-12-01', 'income', 2000, null);
insert into public.weigh_ins (user_id, date, weight_kg) values ('00000000-0000-0000-0000-0000000000d5', '2026-12-05', 80);

create temp table a30 as select public.analytics('2026-12-17', 30) j;
select pg_temp.check((select j->>'from' = '2026-11-18' and j->>'prev_from' = '2026-10-19' from a30), 'bornes de période et période précédente');
select pg_temp.check((select jsonb_array_length(j->'series') = 6 from a30), 'une ligne par jour avec donnée (6 jours)');
select pg_temp.check((select (s->>'prayers')::int = 4 and (s->>'quran_min')::int = 10 and (s->>'work_h')::numeric = 6
    and (s->>'food')::numeric = 2 and (s->>'sleep_prep')::boolean = false and (s->>'workout')::boolean = false
  from a30, jsonb_array_elements(j->'series') s where s->>'date' = '2026-12-15'), 'soir du 15 : prières, Coran, réponses');
select pg_temp.check((select (s->>'workout')::boolean and (s->>'workout_min')::int = 40
  from a30, jsonb_array_elements(j->'series') s where s->>'date' = '2026-12-16'), 'séance du 16 comptée');
select pg_temp.check((select (s->>'mood')::int = 4 and (s->>'sleep_h')::numeric = 7.5 and (s->>'tasks_done')::int = 1 and (s->>'workout')::boolean
  from a30, jsonb_array_elements(j->'series') s where s->>'date' = '2026-12-17'), 'le 17 : matin, tâche, entraînement coché');
select pg_temp.check((select s->>'prayers' is null and s->>'workout' is null and (s->>'expense_cents')::int = 4250
  from a30, jsonb_array_elements(j->'series') s where s->>'date' = '2026-12-10'), 'jour sans bilan : prières inconnues, pas 0');
select pg_temp.check((select (s->>'expense_cents')::int = 3000 from a30, jsonb_array_elements(j->'series') s where s->>'date' = '2026-11-01'),
  'période précédente incluse');
select pg_temp.check((select h->>'name' = 'Lecture' and (h->>'done')::int = 2 and (h->>'possible')::int = 2
  from a30, jsonb_array_elements(j->'habits') h), 'habitude : 2 sur 2 (avant sa création, seuls les soirs cochés comptent)');
select pg_temp.check((select c->>'name' = 'Épicerie' and (c->>'cents')::int = 4250 and (c->>'prev_cents')::int = 3000
  from a30, jsonb_array_elements(j->'categories') c), 'catégorie : période et précédente');
select pg_temp.check((select (j->'streaks'->>'checkin')::int = 3 and (j->'streaks'->>'prayers')::int = 2
  and (j->'streaks'->>'workout')::int = 2 and (j->'streaks'->>'best_prayers')::int = 2 from a30), 'séries en cours : bilans 3, prières 2, sport 2');
select pg_temp.check((select jsonb_array_length(j->'weights') = 1 and j->>'first_date' = '2026-11-01' from a30), 'pesées et première date');
select pg_temp.check((select jsonb_array_length(j->'series') = 4 from (select public.analytics('2026-12-17', 7) j) x),
  '7 jours : 15, 16, 17 et le 10 pour la semaine précédente');

-- Série cassée : un trou d'un jour remet à zéro
select public.save_checkin('evening', '2026-12-13', '{"fajr":true,"dhuhr":true,"asr":true,"maghrib":true,"isha":true}', '{}', '{}');
select pg_temp.check((select (j->'streaks'->>'checkin')::int = 3 and (j->'streaks'->>'best_checkin')::int = 3
  from (select public.analytics('2026-12-17', 30) j) x), 'trou le 14 : la série reste à 3');

-- Isolation
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d6');
select pg_temp.check((select jsonb_array_length(j->'series') = 0 and jsonb_array_length(j->'habits') = 0
  from (select public.analytics('2026-12-17', 365) j) x), 'autre utilisateur : ne voit rien');
reset role;
set role anon;
select pg_temp.check(pg_temp.fails($$select public.analytics('2026-12-17', 30)$$, '42501'), 'anonyme refusé');
reset role;
