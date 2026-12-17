-- Phase 5 : analytique. Tout est recalculé à la demande à partir des tables
-- sources (bilans, séances, tâches, transactions, pesées) ; rien n'est saisi
-- ni stocké en double. Une journée sans donnée reste sans valeur (null), jamais 0.

create or replace function public.analytics(p_today date, p_days int)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_from date;
  v_prev date;
begin
  if p_days not in (7, 30, 90, 365) then
    raise exception 'period must be 7, 30, 90 or 365' using errcode = '22023';
  end if;
  if p_today > current_date + 1 or p_today < current_date - 1 then
    raise exception 'p_today out of range' using errcode = '22023';
  end if;
  v_from := p_today - (p_days - 1);
  v_prev := v_from - p_days;          -- début de la période précédente, de même longueur
  return jsonb_build_object(
    'today', p_today, 'days', p_days, 'from', v_from, 'prev_from', v_prev,
    -- Une ligne par jour qui a au moins une donnée, période précédente incluse.
    'series', coalesce((
      with
      ev as (select * from checkins where kind = 'evening' and date between v_prev and p_today),
      mo as (select * from checkins where kind = 'morning' and date between v_prev and p_today),
      wo as (select date, sum(coalesce(duration_min, 0)) minutes from workouts where date between v_prev and p_today group by date),
      tk as (select done_on date, count(*) n from tasks where done_on between v_prev and p_today group by done_on),
      tx as (select date,
               round(sum(amount) filter (where type = 'income') * 100)::bigint inc,
               round(sum(amount) filter (where type = 'expense') * 100)::bigint exp
             from transactions where date between v_prev and p_today and type <> 'transfer' group by date),
      hb as (select c.date, count(*) filter (where ch.value > 0) n from checkin_habits ch join checkins c on c.id = ch.checkin_id
             where c.date between v_prev and p_today group by c.date),
      days as (
        select date from ev union select date from mo union select date from wo union select date from tk
        union select date from tx union select date from hb)
      select jsonb_agg(jsonb_build_object(
        'date', d.date,
        'evening', ev.id is not null,
        'morning', mo.id is not null,
        'prayers', case when ev.id is null then null else
          (ev.fajr is true)::int + (ev.dhuhr is true)::int + (ev.asr is true)::int + (ev.maghrib is true)::int + (ev.isha is true)::int end,
        'quran_min', ev.quran_minutes,
        'workout', case when wo.date is not null then true when ev.id is null then null else coalesce(ev.workout_done, false) end,
        'workout_min', wo.minutes,
        'cardio_min', ev.cardio_minutes,
        'water_ml', ev.water_ml,
        'mood', mo.mood,
        'sleep_h', mo.sleep_hours,
        'sleep_quality', mo.sleep_quality,
        'work_h', case when jsonb_typeof(ev.answers->'work_hours') = 'number' then (ev.answers->>'work_hours')::numeric end,
        'food', case when jsonb_typeof(ev.answers->'food_quality') = 'number' then (ev.answers->>'food_quality')::numeric end,
        'sleep_prep', case when jsonb_typeof(ev.answers->'sleep_prep') = 'boolean' then (ev.answers->>'sleep_prep')::boolean end,
        'tasks_done', coalesce(tk.n, 0),
        'habits_done', hb.n,
        'income_cents', coalesce(tx.inc, 0),
        'expense_cents', coalesce(tx.exp, 0)
      ) order by d.date)
      from days d
      left join ev on ev.date = d.date
      left join mo on mo.date = d.date
      left join wo on wo.date = d.date
      left join tk on tk.date = d.date
      left join tx on tx.date = d.date
      left join hb on hb.date = d.date
    ), '[]'::jsonb),
    -- Habitudes actives : jours cochés sur les bilans de leur moment, dans la période.
    'habits', coalesce((
      select jsonb_agg(jsonb_build_object('id', h.id, 'name', h.name,
        'done', (select count(*) from checkin_habits ch join checkins c on c.id = ch.checkin_id
                 where ch.habit_id = h.id and ch.value > 0 and c.date between v_from and p_today),
        -- Bilans de son moment depuis sa création, plus ceux d'avant où elle a été cochée (saisie après coup)
        'possible', (select count(*) from checkins c where c.kind = h.slot and c.date between v_from and p_today
          and (c.date >= h.created_at::date or exists (select 1 from checkin_habits x where x.checkin_id = c.id and x.habit_id = h.id))))
        order by h.sort_order, h.name)
      from habits h where h.active), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('name', name, 'cents', cents, 'prev_cents', prev_cents) order by cents desc)
      from (
        select coalesce(c.name, 'Sans catégorie') name,
          round(coalesce(sum(t.amount) filter (where t.date >= v_from), 0) * 100)::bigint cents,
          round(coalesce(sum(t.amount) filter (where t.date < v_from), 0) * 100)::bigint prev_cents
        from transactions t left join categories c on c.id = t.category_id
        where t.type = 'expense' and t.date between v_prev and p_today
        group by 1) x where cents > 0 or prev_cents > 0), '[]'::jsonb),
    'weights', coalesce((select jsonb_agg(jsonb_build_object('date', date, 'kg', weight_kg) order by date)
      from weigh_ins where date between v_from and p_today), '[]'::jsonb),
    'streaks', (
      -- Série en cours : jours consécutifs jusqu'à aujourd'hui (ou hier si aujourd'hui n'est pas encore rempli).
      with runs as (
        select 'checkin' k, date from checkins where kind = 'evening' and date <= p_today
        union all
        select 'prayers', date from checkins where kind = 'evening' and date <= p_today
          and (fajr and dhuhr and asr and maghrib and isha) is true
        union
        select 'workout', date from (
          select date from workouts where date <= p_today
          union select date from checkins where kind = 'evening' and workout_done is true and date <= p_today) w
      ),
      isl as (select k, date, date - (row_number() over (partition by k order by date))::int grp from runs),
      spans as (select k, min(date) s, max(date) e, count(*) n from isl group by k, grp)
      select jsonb_build_object(
        'checkin', coalesce((select n from spans where k = 'checkin' and e >= p_today - 1), 0),
        'prayers', coalesce((select n from spans where k = 'prayers' and e >= p_today - 1), 0),
        'workout', coalesce((select n from spans where k = 'workout' and e >= p_today - 1), 0),
        'best_prayers', coalesce((select max(n) from spans where k = 'prayers'), 0),
        'best_checkin', coalesce((select max(n) from spans where k = 'checkin'), 0))
    ),
    'goals_achieved', (select count(*) from goals where status = 'achieved' and achieved_at::date between v_from and p_today),
    'tasks_open', (select count(*) from tasks where done_at is null),
    'tasks_overdue', (select count(*) from tasks where done_at is null and due_date < p_today),
    'first_date', (select min(d) from (
      select min(date) d from checkins union all select min(date) from workouts
      union all select min(done_on) from tasks union all select min(date) from transactions) f)
  );
end $$;
revoke execute on function public.analytics(date, int) from public, anon;
grant execute on function public.analytics(date, int) to authenticated;
