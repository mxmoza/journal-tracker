-- Notifications (phase 6) : rappels calculés sur les vraies données, dans le fuseau de chacun.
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
create or replace function pg_temp.kinds(u text) returns text language sql as $$
  select coalesce(string_agg(kind, ',' order by kind), '') from public.notifications where user_id = u::uuid
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e5', 'np@test.local'),
  ('00000000-0000-0000-0000-0000000000e6', 'nq@test.local');

-- e5 : Toronto, réglages par défaut (matin 7 h, soir 21 h 30)
-- e6 : Paris, rappel du matin désactivé
update public.profiles set timezone = 'Europe/Paris' where id = '00000000-0000-0000-0000-0000000000e6';
update public.notification_prefs set morning_enabled = false where user_id = '00000000-0000-0000-0000-0000000000e6';

select pg_temp.check((select not email_enabled and push_enabled and bill_reminders and budget_alerts and goal_reminders
  from public.notification_prefs where user_id = '00000000-0000-0000-0000-0000000000e5'), 'courriel désactivé par défaut');

-- Données de e5 (lundi 14 décembre 2026)
insert into public.tasks (user_id, title, due_date) values
  ('00000000-0000-0000-0000-0000000000e5', 'Appeler la banque', '2026-12-14'),
  ('00000000-0000-0000-0000-0000000000e5', 'Rapport', '2026-12-10'),
  ('00000000-0000-0000-0000-0000000000e5', 'Plus tard', '2026-12-20');
insert into public.accounts (id, user_id, name, type) values
  ('e5000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000e5', 'Chèques', 'chequing');
insert into public.recurring_rules (user_id, account_id, type, amount, description, frequency, next_date) values
  ('00000000-0000-0000-0000-0000000000e5', 'e5000000-0000-0000-0000-0000000000a1', 'expense', 1250, 'Loyer', 'monthly', '2026-12-15'),
  ('00000000-0000-0000-0000-0000000000e5', 'e5000000-0000-0000-0000-0000000000a1', 'expense', 15, 'Musique', 'monthly', '2026-12-20');
insert into public.budgets (user_id, category_id, month, amount) values
  ('00000000-0000-0000-0000-0000000000e5', (select id from public.categories where user_id = '00000000-0000-0000-0000-0000000000e5' and name = 'Épicerie' and kind = 'expense'), '2026-12-01', 100);
insert into public.transactions (user_id, account_id, date, type, amount, category_id) values
  ('00000000-0000-0000-0000-0000000000e5', 'e5000000-0000-0000-0000-0000000000a1', '2026-12-09', 'expense', 80,
    (select id from public.categories where user_id = '00000000-0000-0000-0000-0000000000e5' and name = 'Épicerie' and kind = 'expense')),
  ('00000000-0000-0000-0000-0000000000e5', 'e5000000-0000-0000-0000-0000000000a1', '2026-12-12', 'expense', 1234.5,
    (select id from public.categories where user_id = '00000000-0000-0000-0000-0000000000e5' and name = 'Épicerie' and kind = 'expense'));
insert into public.goals (user_id, title, horizon, deadline) values
  ('00000000-0000-0000-0000-0000000000e5', 'Finir le livre', 'short', '2026-12-18'),
  ('00000000-0000-0000-0000-0000000000e5', 'Courir 10 km', 'long', '2027-03-01');
insert into public.checkins (user_id, date, kind, fajr, dhuhr, asr, maghrib, isha) values
  ('00000000-0000-0000-0000-0000000000e5', '2026-12-08', 'evening', true, true, true, true, true),
  ('00000000-0000-0000-0000-0000000000e5', '2026-12-09', 'evening', true, false, true, true, true);
insert into public.workouts (user_id, date, kind) values ('00000000-0000-0000-0000-0000000000e5', '2026-12-10', 'cardio');

-- Une personne connectée ne peut ni calculer ni créer de rappels
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e5');
select pg_temp.check(pg_temp.fails($$select public.generate_notifications()$$, '42501'), 'calcul réservé au serveur');
select pg_temp.check(pg_temp.fails($$select public.pending_deliveries()$$, '42501'), 'envois réservés au serveur');
select pg_temp.check(pg_temp.fails($$insert into public.notifications (user_id, kind, title, body, dedupe_key)
  values ('00000000-0000-0000-0000-0000000000e5', 'tasks_due', 'x', 'y', 'z')$$, '42501'), 'création directe refusée');
reset role;

set role service_role;
-- 6 h 59 à Toronto : trop tôt pour le matin
select pg_temp.check(public.generate_notifications('2026-12-14 11:59+00') = 0
  and pg_temp.kinds('00000000-0000-0000-0000-0000000000e5') = '', 'avant l’heure du matin : rien');
-- 7 h 30 à Toronto, lundi
select pg_temp.check(pg_temp.kinds('00000000-0000-0000-0000-0000000000e5') = '' and public.generate_notifications('2026-12-14 12:30+00') >= 6, 'matin : rappels créés');
select pg_temp.check(pg_temp.kinds('00000000-0000-0000-0000-0000000000e5')
  = 'bill_due,budget_over,goal_deadline,morning_checkin,tasks_due,weekly_report', 'matin : les bons rappels');
select pg_temp.check((select body = '1 tâche prévue aujourd''hui. 1 tâche en retard.' from public.notifications
  where kind = 'tasks_due' and user_id = '00000000-0000-0000-0000-0000000000e5'), 'tâches : compte réel');
select pg_temp.check((select body = 'Loyer : 1 250,00 $ prévu demain.' and dedupe_key = 'bill:' || (select id from public.recurring_rules where description = 'Loyer' and user_id = '00000000-0000-0000-0000-0000000000e5') || ':2026-12-15'
  from public.notifications where user_id = '00000000-0000-0000-0000-0000000000e5' and kind = 'bill_due'), 'facture de demain seulement, montant en $ CA');
select pg_temp.check((select body = 'Budget Épicerie : 1 314,50 $ dépensés sur 100,00 $.' from public.notifications where user_id = '00000000-0000-0000-0000-0000000000e5' and kind = 'budget_over'), 'budget dépassé : vrais montants');
select pg_temp.check((select body = 'Finir le livre : échéance dans 4 jours.' from public.notifications where user_id = '00000000-0000-0000-0000-0000000000e5' and kind = 'goal_deadline'), 'objectif proche seulement');
select pg_temp.check((select body = '2 bilans du soir, 1 jour avec les 5 prières, 1 séance, 0 tâche terminée, 1 314,50 $ de dépenses.'
  from public.notifications where user_id = '00000000-0000-0000-0000-0000000000e5' and kind = 'weekly_report'), 'rapport de la semaine : vraies données');
select pg_temp.check(public.generate_notifications('2026-12-14 13:00+00') = 0, 'pas de doublon au passage suivant');

select pg_temp.check(pg_temp.kinds('00000000-0000-0000-0000-0000000000e6') = '', 'Paris (13 h 30) : rien, matin désactivé');

-- Bilan du matin fait : pas de rappel le lendemain matin
insert into public.checkins (user_id, date, kind) values ('00000000-0000-0000-0000-0000000000e5', '2026-12-15', 'morning');
select public.generate_notifications('2026-12-15 12:15+00');
select pg_temp.check(not exists (select 1 from public.notifications where user_id = '00000000-0000-0000-0000-0000000000e5' and dedupe_key = 'morning:2026-12-15'), 'bilan du matin fait : pas de rappel');
select pg_temp.check(not exists (select 1 from public.notifications where user_id = '00000000-0000-0000-0000-0000000000e5' and dedupe_key like 'week:2026-12-15%'), 'rapport seulement le lundi');

-- Soir : 21 h 45 à Toronto le 15 = 02 h 45 UTC le 16
select public.generate_notifications('2026-12-16 02:45+00');
select pg_temp.check(exists (select 1 from public.notifications where user_id = '00000000-0000-0000-0000-0000000000e5' and dedupe_key = 'evening:2026-12-15'
  and user_id = '00000000-0000-0000-0000-0000000000e5'), 'soir : rappel dans le fuseau local');

-- Rappel précis sur une tâche
update public.tasks set remind_at = '2026-12-16 15:00+00' where title = 'Plus tard';
select public.generate_notifications('2026-12-16 14:50+00');
select pg_temp.check(not exists (select 1 from public.notifications where user_id = '00000000-0000-0000-0000-0000000000e5' and kind = 'task_reminder'), 'rappel de tâche : pas avant l’heure');
select public.generate_notifications('2026-12-16 15:05+00');
select pg_temp.check((select count(*) = 1 from public.notifications where user_id = '00000000-0000-0000-0000-0000000000e5' and kind = 'task_reminder' and body = 'Plus tard'), 'rappel de tâche à l’heure');
update public.tasks set remind_at = '2026-12-17 04:00+00' where title = 'Plus tard';
select public.generate_notifications('2026-12-17 04:05+00');
select pg_temp.check((select count(*) = 1 from public.notifications where user_id = '00000000-0000-0000-0000-0000000000e5' and kind = 'task_reminder'), 'pas de rappel de tâche la nuit (23 h)');

-- Rapport du mois le 1er janvier : données de décembre
select public.generate_notifications('2027-01-01 12:30+00');
select pg_temp.check((select body like '2 bilans du soir,%' and link = '/analytics?days=30' from public.notifications
  where dedupe_key = 'month:2026-12' and user_id = '00000000-0000-0000-0000-0000000000e5'), 'rapport mensuel du mois précédent');

-- Envois : rien tant qu'aucun canal n'est prêt
select pg_temp.check(jsonb_array_length(public.pending_deliveries('2026-12-16 15:10+00')) = 0, 'aucun canal prêt : rien à envoyer');
insert into public.push_tokens (user_id, token, platform) values ('00000000-0000-0000-0000-0000000000e5', 'ExponentPushToken[test]', 'android');
select pg_temp.check((select jsonb_array_length(j) >= 2 and (j->0->'push_tokens'->>0) = 'ExponentPushToken[test]' and j->0->>'email' is null
  from (select public.pending_deliveries('2026-12-16 15:10+00') j) x), 'push prêt : rappels de moins de 24 h');
select pg_temp.check(public.mark_delivered(array(select (e->>'id')::uuid from jsonb_array_elements(public.pending_deliveries('2026-12-16 15:10+00')) e), 'push') >= 2, 'envoi noté');
select pg_temp.check(jsonb_array_length(public.pending_deliveries('2026-12-16 15:10+00')) = 0, 'envoyé : plus en attente');
update public.notification_prefs set email_enabled = true where user_id = '00000000-0000-0000-0000-0000000000e5';
select pg_temp.check((select j->0->>'email' = 'np@test.local' and j->0->'push_tokens' = 'null'::jsonb
  from (select public.pending_deliveries('2026-12-16 15:10+00') j) x), 'courriel activé : adresse fournie');
select pg_temp.check(pg_temp.fails($$select public.mark_delivered('{}', 'sms')$$, '22023'), 'canal inconnu refusé');
select pg_temp.check(public.forget_push_tokens(array['ExponentPushToken[test]']) = 1, 'jeton refusé oublié');
reset role;

-- Boîte de rappels : chacun ne voit et ne modifie que les siens
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e6');
select pg_temp.check((select count(*) from public.notifications where user_id = '00000000-0000-0000-0000-0000000000e5') = 0, 'rappels des autres invisibles');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e5');
select pg_temp.check(pg_temp.fails($$update public.notifications set title = 'x'$$, '42501'), 'texte non modifiable');
update public.notifications set read_at = now() where kind = 'bill_due';
select pg_temp.check((select read_at is not null from public.notifications where user_id = '00000000-0000-0000-0000-0000000000e5' and kind = 'bill_due'), 'marquer lu');
select pg_temp.check(public.mark_all_notifications_read() > 0, 'tout marquer lu');
select pg_temp.check(not exists (select 1 from public.notifications where read_at is null), 'plus rien de non lu');
reset role;
