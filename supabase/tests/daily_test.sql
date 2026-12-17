-- Suivi quotidien (phase 2) : bilans, questions, habitudes, historique.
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
-- Vrai si l'appel échoue (avec le code attendu quand il est donné).
create or replace function pg_temp.fails(sql text, code text default null) returns boolean language plpgsql as $$
begin
  execute sql;
  return false;
exception when others then
  return code is null or sqlstate = code;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'e@test.local'),
  ('00000000-0000-0000-0000-0000000000f1', 'f@test.local');

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');

-- Questions par défaut créées à l'inscription
select pg_temp.check((select count(*) = 10 from public.questions), 'inscription : 10 questions par défaut');
select pg_temp.check((select count(*) = 0 from public.checkins), 'inscription : aucun bilan créé d’avance');

-- Journée vide : rien d'inventé
create temp table d0 as select public.daily_day('2026-12-17') as j;
select pg_temp.check((select j->'morning' = 'null'::jsonb and j->'evening' = 'null'::jsonb and j->'habit_values' = '{}'::jsonb from d0),
  'journée vide : aucun bilan, aucune valeur');
select pg_temp.check((select jsonb_array_length(j->'questions') = 10 from d0), 'journée vide : les questions sont là');

-- Habitudes
insert into public.habits (id, user_id, name, kind, target, slot) values
  ('e0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000e1', 'Lecture', 'duration', 20, 'evening'),
  ('e0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000e1', 'Vitamines', 'boolean', null, 'morning'),
  ('e0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000e1', 'Marche', 'boolean', null, 'evening');

-- Bilan du soir complet
select public.save_checkin('evening', '2026-12-17',
  '{"fajr":true,"dhuhr":true,"asr":false,"maghrib":true,"isha":true,"quran_minutes":15,"workout_done":true,"cardio_minutes":20,"water_ml":2000,"mood":4,"note":"  Bonne journée  "}',
  '{"work_hours":7.5,"work_focus":4,"food_quality":3,"sleep_prep":true,"win":"Fini le rapport"}',
  '{"e0000000-0000-0000-0000-000000000001":25,"e0000000-0000-0000-0000-000000000003":0}');
select pg_temp.check((select fajr and not asr and quran_minutes = 15 and water_ml = 2000 and note = 'Bonne journée'
  from public.checkins where date = '2026-12-17' and kind = 'evening'), 'soir : champs enregistrés, note nettoyée');
select pg_temp.check((select answers = '{"work_hours":7.5,"work_focus":4,"food_quality":3,"sleep_prep":true,"win":"Fini le rapport"}'::jsonb
  from public.checkins where date = '2026-12-17' and kind = 'evening'), 'soir : réponses enregistrées telles quelles');
select pg_temp.check((select count(*) = 1 and min(value) = 25 from public.checkin_habits), 'soir : une habitude à 0 n’est pas comptée');
select pg_temp.check((select prayers_done = 4 and workout_done and habits_done = 1 and habits_total = 3
  from public.daily_stats where date = '2026-12-17'), 'stats du jour recalculées : 4 prières, sport, 1 habitude sur 3');

-- Réenregistrer remplace (pas de doublon)
select public.save_checkin('evening', '2026-12-17', '{"fajr":true}', '{}', '{}');
select pg_temp.check((select count(*) = 1 and bool_and(dhuhr is null) and bool_and(answers = '{}') from public.checkins where kind = 'evening'),
  'réenregistrer : une seule ligne, champs remplacés');
select pg_temp.check((select prayers_done = 1 and not workout_done and habits_done = 0 from public.daily_stats where date = '2026-12-17'),
  'réenregistrer : stats mises à jour');

-- Bilan du matin
select public.save_checkin('morning', '2026-12-17', '{"mood":3,"sleep_quality":4,"sleep_hours":7.25}',
  '{"priority":"Envoyer la soumission","workout_planned":true,"workout_plan":"Jambes"}',
  '{"e0000000-0000-0000-0000-000000000002":1}');
select pg_temp.check((select sleep_hours = 7.25 and answers->>'workout_plan' = 'Jambes' from public.checkins where kind = 'morning'),
  'matin : enregistré');

-- Refus
select pg_temp.check(pg_temp.fails($$select public.save_checkin('morning','2026-12-17','{"fajr":true}','{}','{}')$$, '22023'),
  'matin : une prière n’est pas un champ du matin');
select pg_temp.check(pg_temp.fails($$select public.save_checkin('evening','2026-12-17','{}','{"inventee":1}','{}')$$, '22023'),
  'question inconnue refusée');
select pg_temp.check(pg_temp.fails($$select public.save_checkin('evening','2026-12-17','{}','{"food_quality":9}','{}')$$, '22023'),
  'échelle hors 1 à 5 refusée');
select pg_temp.check(pg_temp.fails($$select public.save_checkin('evening','2026-12-17','{}','{"sleep_prep":"oui"}','{}')$$, '22023'),
  'mauvais type de réponse refusé');
select pg_temp.check(pg_temp.fails($$select public.save_checkin('evening','2026-12-17','{}','{}','{"e0000000-0000-0000-0000-000000000002":1}')$$),
  'habitude du matin refusée dans le bilan du soir');
select pg_temp.check(pg_temp.fails($$select public.save_checkin('evening',current_date + 5,'{}','{}','{}')$$, '22023'),
  'date future refusée');
select pg_temp.check(pg_temp.fails($$select public.save_checkin('evening','2026-12-17','{"water_ml":-5}','{}','{}')$$),
  'eau négative refusée');
-- Un échec ne laisse rien à moitié enregistré
select pg_temp.check((select fajr and dhuhr is null from public.checkins where kind = 'evening'), 'après un refus, le bilan précédent est intact');

-- Question désactivée : plus acceptée, plus affichée
update public.questions set active = false where key = 'win';
select pg_temp.check(pg_temp.fails($$select public.save_checkin('evening','2026-12-17','{}','{"win":"x"}','{}')$$, '22023'),
  'question désactivée refusée');
select pg_temp.check((select jsonb_array_length(public.daily_day('2026-12-17')->'questions') = 9), 'question désactivée masquée');
select public.restore_default_questions();
select pg_temp.check((select count(*) = 10 from public.questions where active), 'questions par défaut remises');

-- Question personnalisée à choix
insert into public.questions (user_id, slot, key, label, answer_type, options, sort_order) values
  ('00000000-0000-0000-0000-0000000000e1', 'evening', 'energie', 'Énergie', 'choice', '["basse","moyenne","haute"]', 80);
select public.save_checkin('evening', '2026-12-16', '{"maghrib":true}', '{"energie":"haute"}', '{}');
select pg_temp.check(pg_temp.fails($$select public.save_checkin('evening','2026-12-16','{}','{"energie":"énorme"}','{}')$$, '22023'),
  'choix hors liste refusé');

-- Habitude archivée : reste visible le jour où elle a été cochée
select public.save_checkin('evening', '2026-12-15', '{}', '{}', '{"e0000000-0000-0000-0000-000000000003":1}');
update public.habits set active = false where id = 'e0000000-0000-0000-0000-000000000003';
select pg_temp.check((select (public.daily_day('2026-12-15')->'habits') @> '[{"name":"Marche","active":false}]'),
  'habitude archivée visible dans son historique');
select pg_temp.check((select not ((public.daily_day('2026-12-17')->'habits') @> '[{"name":"Marche"}]')),
  'habitude archivée absente des jours sans valeur');

-- Historique
create temp table h as select public.daily_history('2026-12-01', '2026-12-31') as j;
select pg_temp.check((select jsonb_array_length(j) = 3 from h), 'historique : seulement les 3 jours saisis');
select pg_temp.check((select j->2 @> '{"date":"2026-12-17","morning":true,"evening":true,"prayers":1}' from h), 'historique : 17 déc. exact');
select pg_temp.check((select j->0 @> '{"date":"2026-12-15","morning":false,"prayers":0,"habits_done":1}' from h), 'historique : 15 déc. exact');

-- Isolement : F ne voit rien de E et ne peut pas cocher ses habitudes
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check((select public.daily_history('2026-12-01', '2026-12-31') = '[]'::jsonb), 'F : historique vide');
select pg_temp.check((select public.daily_day('2026-12-17')->'evening' = 'null'::jsonb), 'F : ne voit pas le bilan de E');
select pg_temp.check(pg_temp.fails($$select public.save_checkin('evening','2026-12-17','{}','{}','{"e0000000-0000-0000-0000-000000000001":1}')$$),
  'F : ne peut pas cocher une habitude de E');

-- Anonyme : aucun accès
reset role;
set role anon;
select pg_temp.check(pg_temp.fails($$select public.save_checkin('evening','2026-12-17','{}','{}','{}')$$, '42501'), 'anonyme : enregistrement refusé');
select pg_temp.check(pg_temp.fails($$select public.daily_day('2026-12-17')$$, '42501'), 'anonyme : lecture refusée');
reset role;
