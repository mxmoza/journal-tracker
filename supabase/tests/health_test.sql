-- Santé, productivité, objectifs, calendrier (phase 4).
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
  ('00000000-0000-0000-0000-0000000000a1', 'p@test.local'),
  ('00000000-0000-0000-0000-0000000000a2', 'q@test.local');

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');

-- Santé vide : rien d'inventé
select pg_temp.check(public.health_summary(current_date, 30)->'latest_weight' = 'null'::jsonb
  and public.health_summary(current_date, 30)->'avg_sleep_hours' = 'null'::jsonb
  and (public.health_summary(current_date, 30)->>'workout_days')::int = 0, 'santé vide : aucune valeur');

-- Poids
insert into public.weigh_ins (user_id, date, weight_kg) values
  ('00000000-0000-0000-0000-0000000000a1', current_date - 20, 82.4),
  ('00000000-0000-0000-0000-0000000000a1', current_date - 1, 80.9);
select pg_temp.check((public.health_summary(current_date, 30)->'latest_weight'->>'kg')::numeric = 80.9, 'dernier poids');
select pg_temp.check(jsonb_array_length(public.health_summary(current_date, 7)->'weights') = 1, 'poids filtrés sur 7 jours');
select pg_temp.check(pg_temp.fails($$insert into public.weigh_ins (user_id, date, weight_kg) values ('00000000-0000-0000-0000-0000000000a1', current_date - 1, 81)$$, '23505'), 'une pesée par jour');

-- Séance avec séries
create temp table w as select public.save_workout(null, current_date, 'strength', 55, null, null, '  Push  ',
  '[{"exercise":"Développé couché","reps":8,"weight_kg":60},{"exercise":"Développé couché","reps":8,"weight_kg":60},{"exercise":"Dips","reps":12,"weight_kg":0}]') as id;
grant select on w to authenticated;
select pg_temp.check((select count(*) from public.workout_sets where workout_id = (select id from w)) = 3, 'séries enregistrées');
select pg_temp.check((select note from public.workouts where id = (select id from w)) = 'Push', 'note nettoyée');
select pg_temp.check((public.health_summary(current_date, 7)->'workouts'->0->>'volume_kg')::numeric = 960, 'volume = 2×8×60');
select pg_temp.check((select workout_done from public.daily_stats where date = current_date), 'stats du jour : entraînement fait');
select public.save_workout((select id from w), current_date - 2, 'strength', 50, null, null, null, '[{"exercise":"Squat","reps":5,"weight_kg":100}]');
select pg_temp.check((select count(*) from public.workout_sets where workout_id = (select id from w)) = 1, 'modif : séries remplacées');
select pg_temp.check(not (select workout_done from public.daily_stats where date = current_date), 'modif : ancien jour recalculé');
select pg_temp.check(pg_temp.fails($$select public.save_workout(null, current_date + 5, 'cardio', 10, null, null, null, '[]')$$, '22023'), 'séance dans le futur refusée');
select pg_temp.check(pg_temp.fails($$select public.save_workout(null, current_date, 'yoga', 10, null, null, null, '[]')$$, '23514'), 'type de séance inconnu refusé');
select pg_temp.check(pg_temp.fails($$select public.save_workout(null, current_date, 'strength', 10, null, null, null, '[{"exercise":"","reps":1}]')$$, '23514'), 'exercice vide refusé');

-- Nutrition et sommeil (depuis le bilan du matin)
insert into public.nutrition_days (user_id, date, calories, protein_g) values
  ('00000000-0000-0000-0000-0000000000a1', current_date, 2200, 150), ('00000000-0000-0000-0000-0000000000a1', current_date - 1, 1800, null);
insert into public.checkins (user_id, date, kind, sleep_hours) values
  ('00000000-0000-0000-0000-0000000000a1', current_date, 'morning', 7.5), ('00000000-0000-0000-0000-0000000000a1', current_date - 1, 'morning', 6.5);
select pg_temp.check((public.health_summary(current_date, 7)->>'avg_calories')::numeric = 2000, 'moyenne calories sur jours saisis');
select pg_temp.check((public.health_summary(current_date, 7)->>'avg_protein_g')::numeric = 150, 'moyenne protéines ignore les vides');
select pg_temp.check((public.health_summary(current_date, 7)->>'avg_sleep_hours')::numeric = 7.0, 'sommeil moyen');
update public.profiles set calories_target = 2300 where id = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.check((public.health_summary(current_date, 7)->'targets'->>'calories')::int = 2300, 'cible calories');
select pg_temp.check(pg_temp.fails($$update public.profiles set calories_target = 5 where id = '00000000-0000-0000-0000-0000000000a1'$$, '23514'), 'cible absurde refusée');

-- Tâches
insert into public.projects (id, user_id, name) values ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'The Lab');
insert into public.tasks (id, user_id, project_id, title, due_date, recurrence) values
  ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-4000-8000-0000000000b1', 'Revue hebdo', current_date - 14, 'weekly'),
  ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-0000-0000-0000000000a1', null, 'Appeler le garage', current_date, null);
create temp table nx as select public.complete_task('00000000-0000-4000-8000-0000000000c1', current_date) as id;
grant select on nx to authenticated;
select pg_temp.check((select due_date from public.tasks where id = (select id from nx)) = current_date + 7 - 0
  or (select due_date from public.tasks where id = (select id from nx)) > current_date, 'récurrence : prochaine après aujourd’hui');
select pg_temp.check((select project_id from public.tasks where id = (select id from nx)) = '00000000-0000-4000-8000-0000000000b1', 'récurrence : garde le projet');
select pg_temp.check((select done_on from public.tasks where id = '00000000-0000-4000-8000-0000000000c1') = current_date, 'date locale de fin');
select pg_temp.check(public.complete_task('00000000-0000-4000-8000-0000000000c1', current_date) is null, 'cocher deux fois ne recrée rien');
select pg_temp.check((select tasks_done from public.daily_stats where date = current_date) = 1, 'stats : 1 tâche faite');
select pg_temp.check((public.overview(current_date)->>'tasks_done_today')::int = 1, 'aperçu : 1 tâche faite');
select pg_temp.check(pg_temp.fails($$select public.complete_task('00000000-0000-4000-8000-0000000000c2', current_date + 10)$$, '22023'), 'date de fin truquée refusée');
select public.reopen_task('00000000-0000-4000-8000-0000000000c1');
select pg_temp.check(not exists (select 1 from public.tasks where id = (select id from nx)), 'décocher retire la copie suivante');
select pg_temp.check((select tasks_done from public.daily_stats where date = current_date) = 0, 'stats recalculées après décochage');

-- Objectifs
insert into public.goals (id, user_id, title, horizon, area, metric, start_value, target_value, current_value, direction, deadline) values
  ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', 'Descendre à 78 kg', 'short', 'health', 'kg', 82, 78, 82, 'down', current_date + 60);
insert into public.tasks (user_id, goal_id, title) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-4000-8000-0000000000d1', 'Cardio 3x');
select pg_temp.check((public.add_goal_update('00000000-0000-4000-8000-0000000000d1', 80, 'bon mois')->>'reached')::boolean = false, 'objectif : pas encore atteint');
select pg_temp.check((select current_value from public.goals where id = '00000000-0000-4000-8000-0000000000d1') = 80, 'valeur courante mise à jour');
select pg_temp.check((public.add_goal_update('00000000-0000-4000-8000-0000000000d1', 77.8, null)->>'reached')::boolean, 'objectif baissier atteint');
select pg_temp.check((select status from public.goals where id = '00000000-0000-4000-8000-0000000000d1') = 'achieved', 'statut atteint');
select pg_temp.check(jsonb_array_length(public.goals_summary(current_date)->0->'updates') = 2
  and (public.goals_summary(current_date)->0->>'tasks_open')::int = 1
  and (public.goals_summary(current_date)->0->>'days_left')::int = 60, 'résumé des objectifs');

-- Calendrier
insert into public.accounts (id, user_id, name, type) values ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', 'Chèques', 'chequing');
insert into public.recurring_rules (user_id, account_id, type, amount, description, frequency, next_date) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-4000-8000-0000000000e1', 'expense', 1200, 'Loyer', 'monthly', current_date + 3);
create temp table cal as select public.calendar_range(current_date - 3, current_date + 40, current_date) as j;
grant select on cal to authenticated;
select pg_temp.check((select count(*) from cal, jsonb_array_elements(j) e where e->>'kind' = 'recurring') = 2, 'calendrier : loyer prévu 2 fois');
select pg_temp.check((select count(*) from cal, jsonb_array_elements(j) e where e->>'kind' = 'workout') = 1
  and (select count(*) from cal, jsonb_array_elements(j) e where e->>'kind' = 'task' and e->>'title' = 'Appeler le garage') = 1
  and (select count(*) from cal, jsonb_array_elements(j) e where e->>'kind' = 'weigh_in') = 1, 'calendrier : séance, tâche, pesée');
select pg_temp.check(pg_temp.fails($$select public.calendar_range(current_date, current_date + 200, current_date)$$, '22023'), 'calendrier : période trop longue refusée');

-- Isolation
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check(jsonb_array_length(public.health_summary(current_date, 30)->'workouts') = 0
  and jsonb_array_length(public.goals_summary(current_date)) = 0
  and jsonb_array_length(public.calendar_range(current_date - 3, current_date + 40, current_date)) = 0, 'Q ne voit rien de P');
select pg_temp.check(public.complete_task('00000000-0000-4000-8000-0000000000c2', current_date) is null, 'Q ne peut pas cocher la tâche de P');
select pg_temp.check(pg_temp.fails($$select public.add_goal_update('00000000-0000-4000-8000-0000000000d1', 1, null)$$, 'P0002'), 'Q ne peut pas modifier l’objectif de P');
select pg_temp.check(pg_temp.fails($$insert into public.tasks (user_id, project_id, title) values ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-4000-8000-0000000000b1', 'x')$$, '42501'), 'Q ne peut pas lier un projet de P');
select pg_temp.check(pg_temp.fails($$select public.save_workout((select id from w), current_date, 'cardio', 1, null, null, null, '[]')$$), 'Q ne peut pas modifier la séance de P');
reset role;
set role anon;
select pg_temp.check(pg_temp.fails($$select public.health_summary(current_date, 7)$$, '42501'), 'anon refusé');
reset role;
