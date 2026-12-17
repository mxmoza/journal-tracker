-- Phase 4 : santé, productivité, objectifs, calendrier.
-- Tout ce qui est lu ici vient de lignes enregistrées par l'utilisateur.

-- ---------------------------------------------------------------------------
-- Profil : cibles quotidiennes (facultatives)
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column calories_target int check (calories_target between 500 and 10000),
  add column protein_target_g int check (protein_target_g between 10 and 500),
  add column water_target_ml int check (water_target_ml between 250 and 10000);

-- ---------------------------------------------------------------------------
-- Santé : contrôles
-- ---------------------------------------------------------------------------
alter table public.workouts
  add constraint workouts_duration check (duration_min <= 1440),
  add constraint workouts_distance check (distance_km between 0 and 1000),
  add constraint workouts_calories check (calories between 0 and 20000),
  add constraint workouts_note check (char_length(note) <= 2000);
create unique index workouts_external on public.workouts (user_id, source, external_id) where external_id is not null;
create index workouts_user_date on public.workouts (user_id, date);

alter table public.workout_sets
  add constraint sets_exercise check (char_length(exercise) between 1 and 80),
  add constraint sets_no check (set_no <= 200),
  add constraint sets_reps check (reps <= 1000),
  add constraint sets_weight check (weight_kg <= 1000);

-- Enregistre une séance et ses séries d'un coup. p_id null = nouvelle séance.
create or replace function public.save_workout(
  p_id uuid, p_date date, p_kind text, p_duration int, p_distance numeric, p_calories int, p_note text, p_sets jsonb
) returns uuid language plpgsql security invoker set search_path = public as $$
declare
  uid uuid := auth.uid();
  wid uuid := p_id;
  old_date date;
  s jsonb;
  n int := 0;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if p_date > current_date + 1 then raise exception 'date in the future' using errcode = '22023'; end if;
  if jsonb_typeof(coalesce(p_sets, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_sets, '[]'::jsonb)) > 200 then
    raise exception 'invalid sets' using errcode = '22023';
  end if;
  if wid is null then
    insert into workouts (user_id, date, kind, duration_min, distance_km, calories, note)
    values (uid, p_date, p_kind, p_duration, p_distance, p_calories, nullif(btrim(p_note), ''))
    returning id into wid;
  else
    select date into old_date from workouts where id = wid;
    if old_date is null then raise exception 'workout not found' using errcode = 'P0002'; end if;
    update workouts set date = p_date, kind = p_kind, duration_min = p_duration, distance_km = p_distance,
      calories = p_calories, note = nullif(btrim(p_note), '') where id = wid;
    delete from workout_sets where workout_id = wid;
  end if;
  for s in select * from jsonb_array_elements(coalesce(p_sets, '[]'::jsonb)) loop
    n := n + 1;
    insert into workout_sets (workout_id, user_id, exercise, set_no, reps, weight_kg)
    values (wid, uid, btrim(s->>'exercise'), n, (s->>'reps')::int, (s->>'weight_kg')::numeric);
  end loop;
  perform refresh_daily_stats(p_date);
  if old_date is not null and old_date <> p_date then perform refresh_daily_stats(old_date); end if;
  return wid;
end $$;
revoke execute on function public.save_workout(uuid, date, text, int, numeric, int, text, jsonb) from public, anon;
grant execute on function public.save_workout(uuid, date, text, int, numeric, int, text, jsonb) to authenticated;

create or replace function public.delete_workout(p_id uuid)
returns void language plpgsql security invoker set search_path = public as $$
declare d date;
begin
  delete from workouts where id = p_id returning date into d;
  if d is not null then perform refresh_daily_stats(d); end if;
end $$;
revoke execute on function public.delete_workout(uuid) from public, anon;
grant execute on function public.delete_workout(uuid) to authenticated;

-- Santé sur une période : séries brutes et moyennes calculées seulement sur les jours avec données.
create or replace function public.health_summary(p_today date, p_days int)
returns jsonb language sql stable security invoker set search_path = public as $$
  with r as (select p_today - (least(greatest(p_days, 7), 400) - 1) as start),
  w as (select date, weight_kg, body_fat_pct from weigh_ins, r where date between r.start and p_today),
  wo as (
    select wk.id, wk.date, wk.kind, wk.duration_min, wk.distance_km, wk.calories, wk.note,
      coalesce((select jsonb_agg(jsonb_build_object('exercise', s.exercise, 'reps', s.reps, 'weight_kg', s.weight_kg) order by s.set_no)
        from workout_sets s where s.workout_id = wk.id), '[]'::jsonb) as sets,
      (select coalesce(sum(s.reps * s.weight_kg), 0) from workout_sets s where s.workout_id = wk.id) as volume_kg
    from workouts wk, r where wk.date between r.start and p_today),
  nu as (select date, calories, protein_g from nutrition_days, r where date between r.start and p_today and (calories is not null or protein_g is not null)),
  sl as (select date, sleep_hours, sleep_quality from checkins, r where kind = 'morning' and date between r.start and p_today and (sleep_hours is not null or sleep_quality is not null)),
  ev as (select date, water_ml, cardio_minutes from checkins, r where kind = 'evening' and date between r.start and p_today)
  select jsonb_build_object(
    'today', p_today, 'from', (select start from r),
    'targets', (select jsonb_build_object('calories', calories_target, 'protein_g', protein_target_g, 'water_ml', water_target_ml, 'height_cm', height_cm) from profiles),
    'weights', coalesce((select jsonb_agg(jsonb_build_object('date', date, 'kg', weight_kg, 'body_fat_pct', body_fat_pct) order by date) from w), '[]'::jsonb),
    'latest_weight', (select jsonb_build_object('date', date, 'kg', weight_kg) from weigh_ins where date <= p_today order by date desc limit 1),
    'workouts', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'date', date, 'kind', kind, 'duration_min', duration_min,
        'distance_km', distance_km, 'calories', calories, 'note', note, 'sets', sets, 'volume_kg', volume_kg) order by date desc) from wo), '[]'::jsonb),
    'workout_days', (select count(distinct date) from wo),
    'workout_minutes', (select coalesce(sum(duration_min), 0) from wo),
    'nutrition', coalesce((select jsonb_agg(jsonb_build_object('date', date, 'calories', calories, 'protein_g', protein_g) order by date) from nu), '[]'::jsonb),
    'avg_calories', (select round(avg(calories)) from nu where calories is not null),
    'avg_protein_g', (select round(avg(protein_g)) from nu where protein_g is not null),
    'sleep', coalesce((select jsonb_agg(jsonb_build_object('date', date, 'hours', sleep_hours, 'quality', sleep_quality) order by date) from sl), '[]'::jsonb),
    'avg_sleep_hours', (select round(avg(sleep_hours), 1) from sl where sleep_hours is not null),
    'water', coalesce((select jsonb_agg(jsonb_build_object('date', date, 'ml', water_ml) order by date) from ev where water_ml is not null), '[]'::jsonb),
    'avg_water_ml', (select round(avg(water_ml)) from ev where water_ml is not null),
    'cardio_minutes', (select coalesce(sum(cardio_minutes), 0) from ev),
    'today_nutrition', (select jsonb_build_object('calories', calories, 'protein_g', protein_g) from nutrition_days where date = p_today)
  );
$$;
revoke execute on function public.health_summary(date, int) from public, anon;
grant execute on function public.health_summary(date, int) to authenticated;

-- ---------------------------------------------------------------------------
-- Productivité : tâches et projets
-- ---------------------------------------------------------------------------
-- done_on : la date locale de l'utilisateur au moment où il coche (done_at est en UTC).
alter table public.tasks
  add column done_on date,
  add column notes text check (char_length(notes) <= 2000),
  add column recurs_from uuid references public.tasks(id) on delete set null;

-- done_on suit done_at : si l'appli ne le donne pas, on prend la date dans le fuseau du profil.
create or replace function public.set_task_done_on()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if new.done_at is null then
    new.done_on := null;
  elsif new.done_on is null then
    new.done_on := (new.done_at at time zone coalesce((select timezone from profiles where id = new.user_id), 'America/Toronto'))::date;
  end if;
  return new;
end $$;
create trigger task_done_on before insert or update on public.tasks
  for each row execute function public.set_task_done_on();
update public.tasks t set done_on = (t.done_at at time zone coalesce(p.timezone, 'America/Toronto'))::date
  from public.profiles p where p.id = t.user_id and t.done_at is not null;
create trigger task_recurs_owner before insert or update on public.tasks
  for each row execute function public.assert_same_owner('tasks', 'recurs_from');
create index tasks_user_done_on on public.tasks (user_id, done_on) where done_on is not null;

alter table public.projects
  add constraint projects_name check (char_length(name) between 1 and 80),
  add column color text check (color ~ '^#[0-9a-fA-F]{6}$');

-- Coche une tâche ; si elle se répète, crée la suivante. Renvoie l'id de la suivante (ou null).
create or replace function public.complete_task(p_id uuid, p_today date)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  t tasks;
  next_id uuid;
  base date;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if p_today not between current_date - 1 and current_date + 1 then raise exception 'bad date' using errcode = '22023'; end if;
  update tasks set done_at = now(), done_on = p_today where id = p_id and done_at is null returning * into t;
  if t.id is null then return null; end if;
  if t.recurrence is not null then
    base := coalesce(t.due_date, p_today);
    loop
      base := case t.recurrence when 'daily' then base + 1 when 'weekly' then base + 7 else (base + interval '1 month')::date end;
      exit when base > p_today;
    end loop;
    insert into tasks (user_id, project_id, goal_id, title, priority, due_date, recurrence, notes, recurs_from)
    values (t.user_id, t.project_id, t.goal_id, t.title, t.priority, base, t.recurrence, t.notes, t.id)
    returning id into next_id;
  end if;
  perform refresh_daily_stats(p_today);
  return next_id;
end $$;
revoke execute on function public.complete_task(uuid, date) from public, anon;
grant execute on function public.complete_task(uuid, date) to authenticated;

-- Décoche ; retire la copie suivante si elle n'a pas encore été faite.
create or replace function public.reopen_task(p_id uuid)
returns void language plpgsql security invoker set search_path = public as $$
declare d date;
begin
  select done_on into d from tasks where id = p_id and done_at is not null;
  if d is null then return; end if;
  update tasks set done_at = null, done_on = null where id = p_id;
  delete from tasks where recurs_from = p_id and done_at is null;
  if d is not null then perform refresh_daily_stats(d); end if;
end $$;
revoke execute on function public.reopen_task(uuid) from public, anon;
grant execute on function public.reopen_task(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Objectifs
-- ---------------------------------------------------------------------------
alter table public.goals
  add column start_value numeric not null default 0,
  add column direction text not null default 'up' check (direction in ('up','down')),
  add constraint goals_title check (char_length(title) between 1 and 120),
  add constraint goals_metric check (char_length(metric) <= 40);
alter table public.goal_updates add constraint goal_updates_note check (char_length(note) <= 500);

-- Nouvelle valeur mesurée : journalisée, reportée sur l'objectif, atteint si la cible est franchie.
create or replace function public.add_goal_update(p_goal uuid, p_value numeric, p_note text)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare g goals; reached boolean;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  select * into g from goals where id = p_goal;
  if g.id is null then raise exception 'goal not found' using errcode = 'P0002'; end if;
  insert into goal_updates (goal_id, user_id, value, note) values (p_goal, g.user_id, p_value, nullif(btrim(p_note), ''));
  reached := g.target_value is not null and case g.direction when 'up' then p_value >= g.target_value else p_value <= g.target_value end;
  update goals set current_value = p_value,
    status = case when reached and status = 'active' then 'achieved' else status end,
    achieved_at = case when reached and status = 'active' then now() else achieved_at end
  where id = p_goal;
  return jsonb_build_object('reached', reached);
end $$;
revoke execute on function public.add_goal_update(uuid, numeric, text) from public, anon;
grant execute on function public.add_goal_update(uuid, numeric, text) to authenticated;

create or replace function public.goals_summary(p_today date)
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', g.id, 'title', g.title, 'horizon', g.horizon, 'area', g.area, 'metric', g.metric,
    'start_value', g.start_value, 'target_value', g.target_value, 'current_value', g.current_value, 'direction', g.direction,
    'deadline', g.deadline, 'status', g.status, 'achieved_at', g.achieved_at,
    'days_left', case when g.deadline is null then null else g.deadline - p_today end,
    'tasks_open', (select count(*) from tasks t where t.goal_id = g.id and t.done_at is null),
    'tasks_done', (select count(*) from tasks t where t.goal_id = g.id and t.done_at is not null),
    'updates', coalesce((select jsonb_agg(jsonb_build_object('value', u.value, 'note', u.note, 'at', u.created_at) order by u.created_at desc)
      from (select * from goal_updates u where u.goal_id = g.id order by created_at desc limit 12) u), '[]'::jsonb)
  ) order by (g.status = 'active') desc, g.deadline nulls last, g.created_at), '[]'::jsonb)
  from goals g;
$$;
revoke execute on function public.goals_summary(date) from public, anon;
grant execute on function public.goals_summary(date) to authenticated;

-- ---------------------------------------------------------------------------
-- Calendrier : rien de stocké à part, tout est lu des tables existantes.
-- ---------------------------------------------------------------------------
create or replace function public.calendar_range(p_from date, p_to date, p_today date)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  items jsonb := '[]'::jsonb;
  r record;
  d date;
  guard int;
begin
  if p_to < p_from or p_to - p_from > 62 then raise exception 'range too large' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(x), '[]'::jsonb) into items from (
    select jsonb_build_object('date', due_date, 'kind', 'task', 'title', title, 'id', id, 'done', done_at is not null, 'priority', priority) x
      from tasks where due_date between p_from and p_to
    union all
    select jsonb_build_object('date', done_on, 'kind', 'task_done', 'title', title, 'id', id)
      from tasks where done_on between p_from and p_to and (due_date is null or due_date <> done_on)
    union all
    select jsonb_build_object('date', date, 'kind', 'checkin', 'title', case kind when 'morning' then 'Bilan du matin' else 'Bilan du soir' end, 'id', id)
      from checkins where date between p_from and p_to
    union all
    select jsonb_build_object('date', date, 'kind', 'workout', 'title', kind, 'id', id, 'minutes', duration_min)
      from workouts where date between p_from and p_to
    union all
    select jsonb_build_object('date', date, 'kind', 'weigh_in', 'title', weight_kg::text || ' kg', 'id', id)
      from weigh_ins where date between p_from and p_to
    union all
    select jsonb_build_object('date', date, 'kind', 'transaction', 'title', coalesce(description, type), 'id', id, 'type', type, 'cents', round(amount * 100)::bigint)
      from transactions where date between p_from and p_to and source = 'recurring'
    union all
    select jsonb_build_object('date', deadline, 'kind', 'goal', 'title', title, 'id', id, 'status', status)
      from goals where deadline between p_from and p_to
    union all
    select jsonb_build_object('date', deadline, 'kind', 'project', 'title', name, 'id', id, 'status', status)
      from projects where deadline between p_from and p_to
    union all
    select jsonb_build_object('date', target_date, 'kind', 'savings_goal', 'title', name, 'id', id)
      from savings_goals where target_date between p_from and p_to
  ) s;
  -- Récurrences futures (pas encore inscrites) : dates prévues, marquées comme prévisions.
  for r in select id, description, type, amount, frequency, next_date from recurring_rules where active loop
    d := r.next_date; guard := 0;
    while d <= p_to and guard < 400 loop
      if d >= p_from and d > p_today then
        items := items || jsonb_build_object('date', d, 'kind', 'recurring', 'title', coalesce(r.description, r.type), 'id', r.id,
          'type', r.type, 'cents', round(r.amount * 100)::bigint);
      end if;
      d := next_occurrence(d, r.frequency); guard := guard + 1;
    end loop;
  end loop;
  return items;
end $$;
revoke execute on function public.calendar_range(date, date, date) from public, anon;
grant execute on function public.calendar_range(date, date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Stats du jour et aperçu : les tâches comptent à la date locale où elles sont cochées.
-- ---------------------------------------------------------------------------
create or replace function public.refresh_daily_stats(p_date date)
returns public.daily_stats
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  result public.daily_stats;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  insert into public.daily_stats as d
    (user_id, date, prayers_done, workout_done, habits_done, habits_total, tasks_done, income, expense, computed_at)
  select uid, p_date,
    coalesce((select (fajr is true)::int + (dhuhr is true)::int + (asr is true)::int
                    + (maghrib is true)::int + (isha is true)::int
              from public.checkins where user_id = uid and date = p_date and kind = 'evening'), 0),
    coalesce((select workout_done from public.checkins
              where user_id = uid and date = p_date and kind = 'evening'), false)
      or exists (select 1 from public.workouts where user_id = uid and date = p_date),
    (select count(*) from public.checkin_habits ch join public.checkins c on c.id = ch.checkin_id
      where c.user_id = uid and c.date = p_date and ch.value > 0),
    (select count(*) from public.habits where user_id = uid and active),
    (select count(*) from public.tasks where user_id = uid and done_on = p_date),
    coalesce((select sum(amount) from public.transactions where user_id = uid and date = p_date and type = 'income'), 0),
    coalesce((select sum(amount) from public.transactions where user_id = uid and date = p_date and type = 'expense'), 0),
    now()
  on conflict (user_id, date) do update set
    prayers_done = excluded.prayers_done, workout_done = excluded.workout_done,
    habits_done = excluded.habits_done, habits_total = excluded.habits_total,
    tasks_done = excluded.tasks_done, income = excluded.income, expense = excluded.expense,
    computed_at = now()
  returning * into result;
  return result;
end $$;

create or replace function public.overview(p_today date)
returns jsonb
language sql stable security invoker set search_path = public as $$
  with
  month_tx as (
    select type, sum(amount) as total from transactions
    where date >= date_trunc('month', p_today)::date and date <= p_today and type <> 'transfer'
    group by type
  ),
  bal as (
    select a.type,
      round(a.opening_balance * 100)
      + coalesce(sum(
          case
            when t.type = 'income' and t.account_id = a.id then 1
            when t.type in ('expense','transfer') and t.account_id = a.id then -1
            when t.type = 'transfer' and t.to_account_id = a.id then 1
          end * round(t.amount * 100)
          * case when a.type in ('credit','liability') then -1 else 1 end
        ), 0) as cents
    from accounts a
    left join transactions t on (t.account_id = a.id or t.to_account_id = a.id) and t.date <= p_today
    where not a.archived
    group by a.id
  ),
  w as (
    select date, weight_kg from weigh_ins where date <= p_today order by date desc limit 1
  ),
  w_prev as (
    select date, weight_kg from weigh_ins where date <= p_today - 30 order by date desc limit 1
  )
  select jsonb_build_object(
    'today', p_today,
    'checkins_today', (select coalesce(jsonb_agg(kind order by kind), '[]'::jsonb) from checkins where date = p_today),
    'evening_checkins', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'date', date, 'fajr', fajr, 'dhuhr', dhuhr, 'asr', asr, 'maghrib', maghrib, 'isha', isha,
        'workout_done', workout_done) order by date), '[]'::jsonb)
      from checkins where kind = 'evening' and date between p_today - 89 and p_today),
    'tasks_open', (
      select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'priority', priority, 'due_date', due_date)
        order by due_date nulls last, priority), '[]'::jsonb)
      from (select id, title, priority, due_date from tasks
            where done_at is null and due_date <= p_today
            order by due_date, priority limit 8) t),
    'tasks_overdue', (select count(*) from tasks where done_at is null and due_date < p_today),
    'tasks_due_today', (select count(*) from tasks where done_at is null and due_date = p_today),
    'tasks_done_today', (select count(*) from tasks where done_on = p_today),
    'month_income_cents', coalesce((select round(total * 100)::bigint from month_tx where type = 'income'), 0),
    'month_expense_cents', coalesce((select round(total * 100)::bigint from month_tx where type = 'expense'), 0),
    'accounts_count', (select count(*) from accounts where not archived),
    'net_worth_cents', (
      select sum(case when type in ('credit','liability') then -cents else cents end)::bigint from bal),
    'weight', (select jsonb_build_object('date', date, 'kg', weight_kg) from w),
    'weight_30d_ago', (select jsonb_build_object('date', date, 'kg', weight_kg) from w_prev),
    'goals_active', (select count(*) from goals where status = 'active'),
    'next_goal', (
      select jsonb_build_object('title', title, 'deadline', deadline, 'current', current_value, 'target', target_value)
      from goals where status = 'active' and deadline >= p_today order by deadline limit 1)
  );
$$;
