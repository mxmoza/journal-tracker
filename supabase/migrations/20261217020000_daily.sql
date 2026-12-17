-- Phase 2 : suivi quotidien
-- Questions par défaut, enregistrement atomique d'un bilan, lecture d'une
-- journée et historique. Tout passe par la RLS (security invoker).

-- ---------------------------------------------------------------------------
-- Questions par défaut : de la configuration, pas des réponses. Chaque
-- utilisateur peut les désactiver, les modifier ou en ajouter.
-- ---------------------------------------------------------------------------
create or replace function public.daily_default_questions()
returns table (slot text, key text, label text, answer_type text, options jsonb, show_if jsonb, sort_order int)
language sql immutable as $$
  values
    ('morning', 'priority',        'Ta priorité du jour',                          'text',    null::jsonb, null::jsonb, 10),
    ('morning', 'workout_planned', 'Entraînement prévu aujourd’hui ?',             'boolean', null, null, 20),
    ('morning', 'workout_plan',    'Quel entraînement ?',                          'text',    null, '{"question":"workout_planned","equals":true}', 30),
    ('evening', 'work_hours',      'Heures de travail',                            'number',  null, null, 10),
    ('evening', 'work_focus',      'Qualité de concentration au travail',          'scale',   null, '{"question":"work_hours","gte":0.5}', 20),
    ('evening', 'food_quality',    'Qualité de l’alimentation',                    'scale',   null, null, 30),
    ('evening', 'food_note',       'Qu’est-ce qui a coincé côté repas ?',          'text',    null, '{"question":"food_quality","lte":2}', 40),
    ('evening', 'sleep_prep',      'Écrans coupés 30 min avant le coucher ?',      'boolean', null, null, 50),
    ('evening', 'win',             'Ta réussite du jour',                          'text',    null, null, 60),
    ('evening', 'improve',         'À améliorer demain',                           'text',    null, null, 70)
$$;

-- Les nouveaux comptes reçoivent les questions par défaut.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  insert into public.notification_prefs (user_id) values (new.id) on conflict do nothing;
  insert into public.questions (user_id, slot, key, label, answer_type, options, show_if, sort_order)
    select new.id, q.slot, q.key, q.label, q.answer_type, q.options, q.show_if, q.sort_order
    from public.daily_default_questions() q
  on conflict (user_id, slot, key) do nothing;
  return new;
end $$;

-- Remettre les questions par défaut manquantes (ne touche pas aux autres).
create or replace function public.restore_default_questions()
returns int language plpgsql security invoker set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  insert into public.questions (user_id, slot, key, label, answer_type, options, show_if, sort_order)
    select auth.uid(), q.slot, q.key, q.label, q.answer_type, q.options, q.show_if, q.sort_order
    from public.daily_default_questions() q
  on conflict (user_id, slot, key) do update set active = true;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.restore_default_questions() from public, anon;
grant execute on function public.restore_default_questions() to authenticated;

-- ---------------------------------------------------------------------------
-- Contraintes supplémentaires
-- ---------------------------------------------------------------------------
alter table public.habits add constraint habits_target_positive check (target is null or target > 0);
alter table public.checkin_habits add constraint checkin_habits_value_nonneg check (value >= 0);
alter table public.questions add constraint questions_choice_options check (
  answer_type <> 'choice' or (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 12));
alter table public.questions add constraint questions_show_if_object check (show_if is null or jsonb_typeof(show_if) = 'object');

-- Une habitude du soir ne se coche que dans le bilan du soir, etc.
create or replace function public.checkin_habit_slot()
returns trigger language plpgsql as $$
begin
  if (select h.slot from public.habits h where h.id = new.habit_id)
     is distinct from (select c.kind from public.checkins c where c.id = new.checkin_id) then
    raise exception 'habit slot does not match check-in' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger ch_slot before insert or update on public.checkin_habits
  for each row execute function public.checkin_habit_slot();

-- ---------------------------------------------------------------------------
-- Enregistrer un bilan en une seule transaction
--   p_fields  : colonnes du bilan (absentes = vides)
--   p_answers : {clé: valeur} des questions du créneau
--   p_habits  : {habit_id: valeur}
-- ---------------------------------------------------------------------------
create or replace function public.save_checkin(
  p_kind text, p_date date, p_fields jsonb, p_answers jsonb, p_habits jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  uid uuid := auth.uid();
  cid uuid;
  k text;
  v jsonb;
  q record;
  allowed text[];
  hid uuid;
  ok boolean;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if p_kind not in ('morning', 'evening') then raise exception 'kind invalide' using errcode = '22023'; end if;
  -- Un jour d'avance au plus, pour couvrir les fuseaux.
  if p_date > current_date + 1 then raise exception 'date future' using errcode = '22023'; end if;
  p_fields := coalesce(p_fields, '{}'); p_answers := coalesce(p_answers, '{}'); p_habits := coalesce(p_habits, '{}');
  if jsonb_typeof(p_fields) <> 'object' or jsonb_typeof(p_answers) <> 'object' or jsonb_typeof(p_habits) <> 'object' then
    raise exception 'objets attendus' using errcode = '22023';
  end if;

  allowed := case p_kind
    when 'morning' then array['mood','sleep_quality','sleep_hours','note']
    else array['mood','fajr','dhuhr','asr','maghrib','isha','quran_minutes','workout_done','cardio_minutes','water_ml','note'] end;
  for k in select jsonb_object_keys(p_fields) loop
    if not k = any(allowed) then raise exception 'champ non autorisé : %', k using errcode = '22023'; end if;
  end loop;

  -- Réponses : seulement des questions actives de ce créneau, au bon type.
  for k, v in select * from jsonb_each(p_answers) loop
    select * into q from public.questions where user_id = uid and slot = p_kind and key = k and active;
    if not found then raise exception 'question inconnue : %', k using errcode = '22023'; end if;
    if jsonb_typeof(v) = 'null' then continue; end if;
    ok := case q.answer_type
      when 'boolean' then jsonb_typeof(v) = 'boolean'
      when 'number'  then jsonb_typeof(v) = 'number'
      when 'scale'   then jsonb_typeof(v) = 'number' and (v #>> '{}')::numeric in (1,2,3,4,5)
      when 'text'    then jsonb_typeof(v) = 'string' and char_length(v #>> '{}') <= 2000
      when 'choice'  then jsonb_typeof(v) = 'string' and q.options ? (v #>> '{}')
      else false end;
    if not ok then raise exception 'réponse invalide pour %', k using errcode = '22023'; end if;
  end loop;

  insert into public.checkins as c (user_id, date, kind, mood, sleep_quality, sleep_hours,
      fajr, dhuhr, asr, maghrib, isha, quran_minutes, workout_done, cardio_minutes, water_ml, answers, note)
  values (uid, p_date, p_kind,
      (p_fields->>'mood')::smallint, (p_fields->>'sleep_quality')::smallint, (p_fields->>'sleep_hours')::numeric,
      (p_fields->>'fajr')::boolean, (p_fields->>'dhuhr')::boolean, (p_fields->>'asr')::boolean,
      (p_fields->>'maghrib')::boolean, (p_fields->>'isha')::boolean,
      (p_fields->>'quran_minutes')::int, (p_fields->>'workout_done')::boolean,
      (p_fields->>'cardio_minutes')::int, (p_fields->>'water_ml')::int,
      jsonb_strip_nulls(p_answers), nullif(btrim(p_fields->>'note'), ''))
  on conflict (user_id, date, kind) do update set
      mood = excluded.mood, sleep_quality = excluded.sleep_quality, sleep_hours = excluded.sleep_hours,
      fajr = excluded.fajr, dhuhr = excluded.dhuhr, asr = excluded.asr, maghrib = excluded.maghrib, isha = excluded.isha,
      quran_minutes = excluded.quran_minutes, workout_done = excluded.workout_done,
      cardio_minutes = excluded.cardio_minutes, water_ml = excluded.water_ml,
      answers = excluded.answers, note = excluded.note
  returning id into cid;

  delete from public.checkin_habits where checkin_id = cid;
  for k, v in select * from jsonb_each(p_habits) loop
    hid := k::uuid;
    if jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric < 0 then
      raise exception 'valeur d’habitude invalide' using errcode = '22023';
    end if;
    if (v #>> '{}')::numeric = 0 then continue; end if;
    if not exists (select 1 from public.habits where id = hid and user_id = uid and active) then
      raise exception 'habitude inconnue' using errcode = '22023';
    end if;
    insert into public.checkin_habits (checkin_id, habit_id, user_id, value) values (cid, hid, uid, (v #>> '{}')::numeric);
  end loop;

  perform public.refresh_daily_stats(p_date);
  return cid;
end $$;
revoke execute on function public.save_checkin(text, date, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_checkin(text, date, jsonb, jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Une journée : les deux bilans, les habitudes et les questions.
-- Les habitudes archivées restent visibles les jours où elles ont été cochées.
-- ---------------------------------------------------------------------------
create or replace function public.daily_day(p_date date)
returns jsonb language sql stable security invoker set search_path = public as $$
  with c as (select * from public.checkins where user_id = (select auth.uid()) and date = p_date),
  hv as (
    select c.kind, ch.habit_id, ch.value from public.checkin_habits ch join c on c.id = ch.checkin_id
  )
  select jsonb_build_object(
    'date', p_date,
    'morning', (select to_jsonb(c) - 'user_id' from c where kind = 'morning'),
    'evening', (select to_jsonb(c) - 'user_id' from c where kind = 'evening'),
    'habit_values', coalesce((select jsonb_object_agg(habit_id::text, value) from hv), '{}'::jsonb),
    'habits', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'name', h.name, 'kind', h.kind,
        'target', h.target, 'slot', h.slot, 'active', h.active) order by h.slot, h.sort_order, h.created_at)
      from public.habits h where h.user_id = (select auth.uid())
        and (h.active or h.id in (select habit_id from hv))), '[]'::jsonb),
    'questions', coalesce((select jsonb_agg(jsonb_build_object('key', q.key, 'slot', q.slot, 'label', q.label,
        'answer_type', q.answer_type, 'options', q.options, 'show_if', q.show_if) order by q.slot, q.sort_order, q.key)
      from public.questions q where q.user_id = (select auth.uid()) and q.active), '[]'::jsonb)
  )
$$;
revoke execute on function public.daily_day(date) from public, anon;
grant execute on function public.daily_day(date) to authenticated;

-- ---------------------------------------------------------------------------
-- Historique : un résumé par jour ayant au moins un bilan, calculé sur les
-- bilans eux-mêmes (pas d'estimation pour les jours sans saisie).
-- ---------------------------------------------------------------------------
create or replace function public.daily_history(p_from date, p_to date)
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(d order by d->>'date'), '[]'::jsonb) from (
    select jsonb_build_object(
      'date', c.date,
      'morning', bool_or(c.kind = 'morning'),
      'evening', bool_or(c.kind = 'evening'),
      'prayers', max(case when c.kind = 'evening' then
          (c.fajr is true)::int + (c.dhuhr is true)::int + (c.asr is true)::int + (c.maghrib is true)::int + (c.isha is true)::int end),
      'workout', bool_or(c.kind = 'evening' and c.workout_done is true),
      'mood', max(c.mood) filter (where c.kind = 'evening'),
      'habits_done', (select count(*) from public.checkin_habits ch join public.checkins c2 on c2.id = ch.checkin_id
                      where c2.user_id = (select auth.uid()) and c2.date = c.date)
    ) as d
    from public.checkins c
    where c.user_id = (select auth.uid()) and c.date between p_from and p_to
    group by c.date
  ) x
$$;
revoke execute on function public.daily_history(date, date) from public, anon;
grant execute on function public.daily_history(date, date) to authenticated;
