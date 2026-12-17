-- Synchro santé (phase 7) : seules les mesures reçues sont enregistrées, la saisie manuelle prime.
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
  ('00000000-0000-0000-0000-0000000000e7', 'hs@test.local'),
  ('00000000-0000-0000-0000-0000000000e8', 'ht@test.local');

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e7');
insert into public.weigh_ins (user_id, date, weight_kg) values ('00000000-0000-0000-0000-0000000000e7', '2026-12-10', 81);

create temp table r1 as select public.import_health_data('healthkit',
  '[{"date":"2026-12-10","weight_kg":80.2},{"date":"2026-12-11","weight_kg":80.4,"body_fat_pct":18.5}]',
  '[{"external_id":"HK-1","date":"2026-12-11","kind":"cardio","duration_min":35,"distance_km":5.2,"calories":320},
    {"external_id":"HK-2","date":"2026-12-12","kind":"strength","duration_min":50}]') j;
select pg_temp.check((select j = '{"weigh_ins_saved":1,"weigh_ins_kept_manual":1,"workouts_added":2,"workouts_updated":0}'::jsonb from r1), 'premier import : compte exact');
select pg_temp.check((select weight_kg = 81 and source = 'manual' from public.weigh_ins where date = '2026-12-10'), 'pesée manuelle gardée');
select pg_temp.check((select weight_kg = 80.4 and body_fat_pct = 18.5 and source = 'healthkit' from public.weigh_ins where date = '2026-12-11'), 'pesée importée');
select pg_temp.check((select workout_done from public.daily_stats where date = '2026-12-11'), 'stats du jour recalculées');

-- Réimport : mise à jour, pas de doublon
create temp table r2 as select public.import_health_data('healthkit', '[]',
  '[{"external_id":"HK-1","date":"2026-12-11","kind":"cardio","duration_min":40}]') j;
select pg_temp.check((select (j->>'workouts_updated')::int = 1 and (j->>'workouts_added')::int = 0 from r2), 'réimport : mise à jour');
select pg_temp.check((select count(*) = 2 from public.workouts), 'pas de doublon de séance');
select pg_temp.check((select duration_min = 40 and distance_km is null from public.workouts where external_id = 'HK-1'), 'séance mise à jour');
select pg_temp.check((select workouts = 3 and weigh_ins = 1 from public.health_sync_state where source = 'healthkit'), 'état de synchro tenu');

-- Même identifiant venant d'une autre source : séance distincte
select public.import_health_data('health_connect', '[]', '[{"external_id":"HK-1","date":"2026-12-13","kind":"other","duration_min":20}]') \g /dev/null
select pg_temp.check((select count(*) = 3 from public.workouts), 'sources séparées');

-- Refus
select pg_temp.check(pg_temp.fails($$select public.import_health_data('fitbit', '[]', '[]')$$, '22023'), 'source inconnue refusée');
select pg_temp.check(pg_temp.fails($$select public.import_health_data('healthkit', '[]', '[{"date":"2026-12-11","kind":"cardio"}]')$$, '22023'), 'séance sans identifiant refusée');
select pg_temp.check(pg_temp.fails($$select public.import_health_data('healthkit', '[{"date":"2030-01-01","weight_kg":80}]', '[]')$$, '22023'), 'date future refusée');
select pg_temp.check(pg_temp.fails($$select public.import_health_data('healthkit', '[{"date":"2026-12-12","weight_kg":900}]', '[]')$$, '23514'), 'poids impossible refusé');
select pg_temp.check(pg_temp.fails($$select public.import_health_data('healthkit', '[]', '[{"external_id":"x","date":"2026-12-12","kind":"yoga"}]')$$, '23514'), 'type de séance inconnu refusé');
select pg_temp.check(pg_temp.fails($$insert into public.health_sync_state (user_id, source, last_synced_at) values ('00000000-0000-0000-0000-0000000000e7', 'healthkit', now())$$, '42501'), 'état non modifiable à la main');

-- Chacun ses données
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e8');
select pg_temp.check((select count(*) = 0 from public.workouts) and (select count(*) = 0 from public.health_sync_state), 'données des autres invisibles');
select public.import_health_data('healthkit', '[{"date":"2026-12-10","weight_kg":70}]', '[]') \g /dev/null
select pg_temp.check((select count(*) = 1 from public.weigh_ins where user_id = '00000000-0000-0000-0000-0000000000e8'), 'import rangé chez la bonne personne');
reset role;
select pg_temp.check((select weight_kg = 81 from public.weigh_ins where user_id = '00000000-0000-0000-0000-0000000000e7' and date = '2026-12-10'), 'pesée de l’autre intacte');
set role anon;
select pg_temp.check(pg_temp.fails($$select public.import_health_data('healthkit', '[]', '[]')$$, '42501'), 'anonyme refusé');
reset role;
