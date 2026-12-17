-- Phase 1 : préférences d'affichage, soldes et données de l'aperçu.

alter table public.profiles
  add column theme text not null default 'system' check (theme in ('system','light','dark')),
  add column week_start smallint not null default 1 check (week_start in (0, 1));

-- Un fuseau horaire invalide fausserait toutes les dates du suivi.
create or replace function public.validate_timezone()
returns trigger language plpgsql as $$
begin
  perform now() at time zone new.timezone;
  return new;
exception when invalid_parameter_value then
  raise exception 'Fuseau horaire inconnu : %', new.timezone using errcode = '22023';
end $$;

create trigger profiles_timezone before insert or update of timezone on public.profiles
  for each row execute function public.validate_timezone();

-- Les heures de rappel doivent tomber sur un quart d'heure (la tâche planifiée tourne aux 15 min).
alter table public.notification_prefs
  add constraint morning_quarter check (extract(minute from morning_time)::int % 15 = 0 and extract(second from morning_time) = 0),
  add constraint evening_quarter check (extract(minute from evening_time)::int % 15 = 0 and extract(second from evening_time) = 0);

-- Solde de chaque compte, en cents, avec la même convention que packages/core :
-- pour un crédit ou un passif, le solde est le montant dû.
-- security_invoker : la vue applique la RLS de la personne qui la lit.
create view public.account_balances with (security_invoker = true) as
select a.id, a.user_id, a.name, a.type, a.currency, a.archived,
  (round(a.opening_balance * 100)
   + coalesce(sum(
       case
         when t.type = 'income' and t.account_id = a.id then 1
         when t.type in ('expense','transfer') and t.account_id = a.id then -1
         when t.type = 'transfer' and t.to_account_id = a.id then 1
       end * round(t.amount * 100)
       * case when a.type in ('credit','liability') then -1 else 1 end
     ), 0))::bigint as balance_cents
from public.accounts a
left join public.transactions t on t.account_id = a.id or t.to_account_id = a.id
group by a.id;

-- Tout ce dont l'aperçu a besoin, en un appel. Aucune valeur inventée :
-- chaque champ vient d'une ligne enregistrée, ou vaut null / 0 quand il n'y a rien.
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
    'tasks_done_today', (select count(*) from tasks where done_at::date = p_today),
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

revoke execute on function public.overview(date) from public, anon;
grant execute on function public.overview(date) to authenticated;
grant select on public.account_balances to authenticated;
revoke all on public.account_balances from anon;
