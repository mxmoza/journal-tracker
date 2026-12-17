-- Phase 6 : notifications. Les rappels sont calculés en base à partir des vraies
-- données (bilans faits ou non, tâches, factures récurrentes, budgets, objectifs),
-- dans le fuseau horaire de chaque personne. Ils vont dans une boîte de rappels
-- (table notifications) ; l'envoi par courriel ou push est fait par la fonction
-- Edge « notify », qui ne fait rien tant que ses clés ne sont pas configurées.

-- ---------------------------------------------------------------------------
-- Nouvelles préférences
-- ---------------------------------------------------------------------------
alter table public.notification_prefs
  add column email_enabled boolean not null default false,   -- courriel : désactivé tant que la personne ne l'active pas
  add column push_enabled boolean not null default true,
  add column bill_reminders boolean not null default true,
  add column budget_alerts boolean not null default true,
  add column goal_reminders boolean not null default true;

-- ---------------------------------------------------------------------------
-- Boîte de rappels
-- ---------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('morning_checkin','evening_checkin','tasks_due','task_reminder',
    'bill_due','budget_over','goal_deadline','weekly_report','monthly_report')),
  title text not null check (char_length(title) <= 120),
  body text not null check (char_length(body) <= 500),
  link text check (link ~ '^/[a-z]'),                  -- chemin interne seulement
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  email_sent_at timestamptz,
  push_sent_at timestamptz,
  unique (user_id, dedupe_key)
);
create index notifications_user_created on public.notifications (user_id, created_at desc);
create index notifications_pending on public.notifications (created_at) where email_sent_at is null or push_sent_at is null;

alter table public.notifications enable row level security;
create policy "read own notifications" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
create policy "update own notifications" on public.notifications
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "delete own notifications" on public.notifications
  for delete to authenticated using (user_id = (select auth.uid()));
-- Seule la base crée des rappels ; la personne peut seulement les marquer lus.
revoke insert, update on public.notifications from authenticated, anon;
grant update (read_at) on public.notifications to authenticated;

-- Montant au format canadien français : 1 234,50
create or replace function public.fmt_cad(p numeric)
returns text language sql immutable set search_path = public as $$
  select translate(to_char(p, 'FM999,999,990.00'), ',.', ' ,')
$$;
revoke execute on function public.fmt_cad(numeric) from public, anon;
grant execute on function public.fmt_cad(numeric) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Calcul des rappels dus. Appelée toutes les 15 minutes par la tâche planifiée
-- (fonction Edge notify), avec la clé de service seulement.
-- Fenêtre : un rappel à heure fixe est créé dans les 3 h qui suivent l'heure
-- choisie ; la clé de dédoublonnage garantit qu'il n'est créé qu'une fois.
-- Les alertes sans heure fixe (budget, rappel de tâche) ne sont créées
-- qu'entre l'heure du bilan du matin et 22 h, heure locale.
-- ---------------------------------------------------------------------------
create or replace function public.generate_notifications(p_now timestamptz default now())
returns int language plpgsql security definer set search_path = public as $$
declare
  u record;
  v_local timestamp;
  v_date date;
  v_time time;
  v_morning boolean;
  v_day boolean;
  v_count int := 0;
  v_n int;
  r record;
  v_from date;
  v_to date;
begin
  for u in
    select p.id, p.timezone, n.*
    from profiles p join notification_prefs n on n.user_id = p.id
  loop
    v_local := p_now at time zone u.timezone;
    v_date := v_local::date;
    v_time := v_local::time;
    v_morning := v_time - u.morning_time between interval '0' and interval '3 hours';
    v_day := v_time >= u.morning_time and v_time < time '22:00';

    -- Bilan du matin pas encore fait
    if u.morning_enabled and v_morning
       and not exists (select 1 from checkins where user_id = u.id and date = v_date and kind = 'morning') then
      insert into notifications (user_id, kind, title, body, link, dedupe_key)
      values (u.id, 'morning_checkin', 'Bilan du matin', 'Ton bilan du matin n''est pas encore rempli.', '/daily', 'morning:' || v_date)
      on conflict (user_id, dedupe_key) do nothing;
      get diagnostics v_n = row_count; v_count := v_count + v_n;
    end if;

    -- Bilan du soir pas encore fait
    if u.evening_enabled and v_time - u.evening_time between interval '0' and interval '3 hours'
       and not exists (select 1 from checkins where user_id = u.id and date = v_date and kind = 'evening') then
      insert into notifications (user_id, kind, title, body, link, dedupe_key)
      values (u.id, 'evening_checkin', 'Bilan du soir', 'Ton bilan du soir n''est pas encore rempli.', '/daily', 'evening:' || v_date)
      on conflict (user_id, dedupe_key) do nothing;
      get diagnostics v_n = row_count; v_count := v_count + v_n;
    end if;

    if u.task_reminders then
      -- Résumé des tâches du jour et en retard, une fois par jour avec le matin
      if v_morning then
        select count(*) filter (where due_date = v_date) as today, count(*) filter (where due_date < v_date) as late
          into r from tasks where user_id = u.id and done_at is null and due_date <= v_date;
        if r.today + r.late > 0 then
          insert into notifications (user_id, kind, title, body, link, dedupe_key)
          values (u.id, 'tasks_due', 'Tâches du jour',
            concat_ws(' ',
              case when r.today > 0 then r.today || case when r.today = 1 then ' tâche prévue aujourd''hui.' else ' tâches prévues aujourd''hui.' end end,
              case when r.late > 0 then r.late || case when r.late = 1 then ' tâche en retard.' else ' tâches en retard.' end end),
            '/productivity', 'tasks:' || v_date)
          on conflict (user_id, dedupe_key) do nothing;
          get diagnostics v_n = row_count; v_count := v_count + v_n;
        end if;
      end if;
      -- Rappels précis posés sur une tâche (moins de 24 h de retard)
      if v_day then
        insert into notifications (user_id, kind, title, body, link, dedupe_key)
        select u.id, 'task_reminder', 'Rappel de tâche', left(t.title, 200), '/productivity',
          'task:' || t.id || ':' || to_char(t.remind_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI')
        from tasks t
        where t.user_id = u.id and t.done_at is null and t.remind_at <= p_now and t.remind_at > p_now - interval '24 hours'
        on conflict (user_id, dedupe_key) do nothing;
        get diagnostics v_n = row_count; v_count := v_count + v_n;
      end if;
    end if;

    -- Paiements récurrents prévus demain
    if u.bill_reminders and v_morning then
      insert into notifications (user_id, kind, title, body, link, dedupe_key)
      select u.id, 'bill_due', 'Paiement demain',
        coalesce(nullif(r2.description, ''), 'Paiement récurrent') || ' : '
          || public.fmt_cad(r2.amount) || ' $ prévu demain.',
        '/finance', 'bill:' || r2.id || ':' || r2.next_date
      from recurring_rules r2
      where r2.user_id = u.id and r2.active and r2.type = 'expense' and r2.next_date = v_date + 1
      on conflict (user_id, dedupe_key) do nothing;
      get diagnostics v_n = row_count; v_count := v_count + v_n;
    end if;

    -- Budget du mois dépassé (une seule fois par budget et par mois)
    if u.budget_alerts and v_day then
      insert into notifications (user_id, kind, title, body, link, dedupe_key)
      select u.id, 'budget_over', 'Budget dépassé',
        'Budget ' || c.name || ' : ' || public.fmt_cad(s.spent) || ' $ dépensés sur '
          || public.fmt_cad(b.amount) || ' $.',
        '/finance', 'budget:' || b.id || ':' || to_char(b.month, 'YYYY-MM')
      from budgets b
      join categories c on c.id = b.category_id
      join lateral (
        select sum(t.amount) spent from transactions t
        where t.user_id = u.id and t.type = 'expense' and t.category_id = b.category_id
          and t.date >= b.month and t.date <= v_date
      ) s on true
      where b.user_id = u.id and b.month = date_trunc('month', v_date)::date and s.spent > b.amount
      on conflict (user_id, dedupe_key) do nothing;
      get diagnostics v_n = row_count; v_count := v_count + v_n;
    end if;

    -- Objectif actif dont l'échéance arrive dans 7 jours ou moins (une fois par échéance)
    if u.goal_reminders and v_morning then
      insert into notifications (user_id, kind, title, body, link, dedupe_key)
      select u.id, 'goal_deadline', 'Échéance d''objectif',
        left(g.title, 200) || case when g.deadline = v_date then ' : échéance aujourd''hui.'
          else ' : échéance dans ' || (g.deadline - v_date) || case when g.deadline - v_date = 1 then ' jour.' else ' jours.' end end,
        '/goals', 'goal:' || g.id || ':' || g.deadline
      from goals g
      where g.user_id = u.id and g.status = 'active' and g.deadline between v_date and v_date + 7
      on conflict (user_id, dedupe_key) do nothing;
      get diagnostics v_n = row_count; v_count := v_count + v_n;
    end if;

    -- Rapport hebdomadaire le lundi (7 jours précédents) et mensuel le 1er (mois précédent)
    for r in
      select 'weekly_report' kind, 'Ta semaine' title, v_date - 7 f, v_date - 1 t, 'week:' || v_date k
      where u.weekly_report and v_morning and extract(isodow from v_date) = 1
      union all
      select 'monthly_report', 'Ton mois', (date_trunc('month', v_date) - interval '1 month')::date, v_date - 1, 'month:' || to_char(v_date - 1, 'YYYY-MM')
      where u.monthly_report and v_morning and extract(day from v_date) = 1
    loop
      v_from := r.f; v_to := r.t;
      insert into notifications (user_id, kind, title, body, link, dedupe_key)
      select u.id, r.kind, r.title,
        case when s.evenings + s.workouts + s.tasks + s.tx = 0
          then 'Aucune donnée enregistrée sur la période.'
          else concat_ws(' ',
            s.evenings || ' bilan' || case when s.evenings > 1 then 's' else '' end || ' du soir,',
            s.prayers || ' jour' || case when s.prayers > 1 then 's' else '' end || ' avec les 5 prières,',
            s.workouts || ' séance' || case when s.workouts > 1 then 's' else '' end || ',',
            s.tasks || ' tâche' || case when s.tasks > 1 then 's' else '' end || ' terminée' || case when s.tasks > 1 then 's' else '' end || ',',
            public.fmt_cad(s.spent) || ' $ de dépenses.')
        end,
        '/analytics?days=' || case when r.kind = 'weekly_report' then '7' else '30' end,
        r.k
      from (
        select
          (select count(*) from checkins where user_id = u.id and kind = 'evening' and date between v_from and v_to) evenings,
          (select count(*) from checkins where user_id = u.id and kind = 'evening' and date between v_from and v_to
             and fajr and dhuhr and asr and maghrib and isha) prayers,
          (select count(*) from workouts where user_id = u.id and date between v_from and v_to) workouts,
          (select count(*) from tasks where user_id = u.id and done_on between v_from and v_to) tasks,
          (select count(*) from transactions where user_id = u.id and date between v_from and v_to) tx,
          (select coalesce(sum(amount), 0) from transactions where user_id = u.id and type = 'expense' and date between v_from and v_to) spent
      ) s
      on conflict (user_id, dedupe_key) do nothing;
      get diagnostics v_n = row_count; v_count := v_count + v_n;
    end loop;
  end loop;
  return v_count;
end $$;
revoke execute on function public.generate_notifications(timestamptz) from public, anon, authenticated;
grant execute on function public.generate_notifications(timestamptz) to service_role;

-- ---------------------------------------------------------------------------
-- Envois à faire : rappels de moins de 24 h pas encore envoyés par un canal
-- activé. Renvoie l'adresse courriel et les jetons push nécessaires.
-- ---------------------------------------------------------------------------
create or replace function public.pending_deliveries(p_now timestamptz default now(), p_limit int default 200)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select n.id, n.kind, n.title, n.body, n.link,
      case when p.email_enabled and n.email_sent_at is null then au.email end as email,
      case when p.push_enabled and n.push_sent_at is null then
        (select coalesce(jsonb_agg(t.token), '[]'::jsonb) from push_tokens t where t.user_id = n.user_id) end as push_tokens
    from notifications n
    join notification_prefs p on p.user_id = n.user_id
    join auth.users au on au.id = n.user_id
    where n.created_at > p_now - interval '24 hours' and n.read_at is null
      and ((p.email_enabled and n.email_sent_at is null)
        or (p.push_enabled and n.push_sent_at is null and exists (select 1 from push_tokens t where t.user_id = n.user_id)))
    order by n.created_at
    limit least(greatest(p_limit, 1), 500)
  ) x
$$;
revoke execute on function public.pending_deliveries(timestamptz, int) from public, anon, authenticated;
grant execute on function public.pending_deliveries(timestamptz, int) to service_role;

create or replace function public.mark_delivered(p_ids uuid[], p_channel text)
returns int language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if p_channel = 'email' then
    update notifications set email_sent_at = now() where id = any(p_ids) and email_sent_at is null;
  elsif p_channel = 'push' then
    update notifications set push_sent_at = now() where id = any(p_ids) and push_sent_at is null;
  else
    raise exception 'channel must be email or push' using errcode = '22023';
  end if;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.mark_delivered(uuid[], text) from public, anon, authenticated;
grant execute on function public.mark_delivered(uuid[], text) to service_role;

-- Jeton push refusé par le service (appareil désinscrit) : on l'oublie.
create or replace function public.forget_push_tokens(p_tokens text[])
returns int language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  delete from push_tokens where token = any(p_tokens);
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.forget_push_tokens(text[]) from public, anon, authenticated;
grant execute on function public.forget_push_tokens(text[]) to service_role;

-- Marquer tous ses rappels comme lus
create or replace function public.mark_all_notifications_read()
returns int language plpgsql security invoker set search_path = public as $$
declare v_n int;
begin
  update notifications set read_at = now() where user_id = (select auth.uid()) and read_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.mark_all_notifications_read() from public, anon;
grant execute on function public.mark_all_notifications_read() to authenticated;
