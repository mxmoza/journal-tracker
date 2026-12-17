-- Phase 3 : finances
-- Catégories par défaut, cohérence des références, doublons, récurrences,
-- import CSV idempotent, résumé et rapport du mois. Montants en numeric(14,2).

-- ---------------------------------------------------------------------------
-- Catégories par défaut (configuration modifiable, pas des montants)
-- ---------------------------------------------------------------------------
create or replace function public.finance_default_categories()
returns table (kind text, name text)
language sql immutable as $$
  values
    ('expense', 'Logement'), ('expense', 'Épicerie'), ('expense', 'Restaurants'), ('expense', 'Transport'),
    ('expense', 'Essence'), ('expense', 'Assurances'), ('expense', 'Téléphone et internet'), ('expense', 'Santé'),
    ('expense', 'Abonnements'), ('expense', 'Shopping'), ('expense', 'Loisirs'), ('expense', 'Voyages'),
    ('expense', 'Éducation'), ('expense', 'Dons et cadeaux'), ('expense', 'Frais bancaires'), ('expense', 'Impôts'),
    ('expense', 'Autres dépenses'),
    ('income', 'Salaire'), ('income', 'Travail autonome'), ('income', 'Remboursements'),
    ('income', 'Intérêts et dividendes'), ('income', 'Cadeaux reçus'), ('income', 'Autres revenus')
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  insert into public.notification_prefs (user_id) values (new.id) on conflict do nothing;
  insert into public.questions (user_id, slot, key, label, answer_type, options, show_if, sort_order)
    select new.id, q.slot, q.key, q.label, q.answer_type, q.options, q.show_if, q.sort_order
    from public.daily_default_questions() q
  on conflict (user_id, slot, key) do nothing;
  insert into public.categories (user_id, kind, name)
    select new.id, c.kind, c.name from public.finance_default_categories() c
  on conflict (user_id, kind, name) do nothing;
  return new;
end $$;

create or replace function public.restore_default_categories()
returns int language plpgsql security invoker set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  insert into public.categories (user_id, kind, name)
    select auth.uid(), c.kind, c.name from public.finance_default_categories() c
  on conflict (user_id, kind, name) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.restore_default_categories() from public, anon;
grant execute on function public.restore_default_categories() to authenticated;

-- ---------------------------------------------------------------------------
-- Références : toujours vers ses propres lignes
-- ---------------------------------------------------------------------------
create trigger rr_category_owner before insert or update on public.recurring_rules
  for each row execute function public.assert_same_owner('categories', 'category_id');
create trigger goal_account_owner before insert or update on public.savings_goals
  for each row execute function public.assert_same_owner('accounts', 'account_id');
create trigger debt_account_owner before insert or update on public.debts
  for each row execute function public.assert_same_owner('accounts', 'account_id');
create trigger cat_parent_owner before insert or update on public.categories
  for each row execute function public.assert_same_owner('categories', 'parent_id');
create trigger tx_rule_owner before insert or update on public.transactions
  for each row execute function public.assert_same_owner('recurring_rules', 'recurring_rule_id');
create trigger account_connection_owner before insert or update on public.accounts
  for each row execute function public.assert_same_owner('bank_connections', 'bank_connection_id');

alter table public.savings_goals add constraint savings_goals_name check (char_length(name) between 1 and 80);
alter table public.debts add constraint debts_name check (char_length(name) between 1 and 80);
alter table public.debts add constraint debts_min_payment check (min_payment is null or min_payment >= 0);
alter table public.recurring_rules add constraint recurring_description check (description is null or char_length(description) <= 300);
alter table public.accounts add constraint accounts_currency_cad check (currency = 'CAD');
alter table public.accounts add constraint accounts_institution check (institution is null or char_length(institution) <= 80);

-- Une catégorie doit correspondre au type : revenu → catégorie de revenu,
-- dépense → catégorie de dépense, transfert → aucune. Budget → dépense.
create or replace function public.check_category_kind()
returns trigger language plpgsql as $$
declare k text;
begin
  if new.category_id is null then return new; end if;
  select kind into k from public.categories where id = new.category_id;
  if tg_table_name = 'budgets' then
    if k <> 'expense' then raise exception 'un budget porte sur une catégorie de dépense' using errcode = '23514'; end if;
  elsif new.type = 'transfer' or k is distinct from new.type then
    raise exception 'catégorie incompatible avec le type' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger tx_category_kind before insert or update on public.transactions
  for each row execute function public.check_category_kind();
create trigger rr_category_kind before insert or update on public.recurring_rules
  for each row execute function public.check_category_kind();
create trigger budget_category_kind before insert or update on public.budgets
  for each row execute function public.check_category_kind();

-- Pas de transaction sur un compte archivé
create or replace function public.check_account_open()
returns trigger language plpgsql as $$
begin
  if exists (select 1 from public.accounts where id in (new.account_id, new.to_account_id) and archived) then
    raise exception 'compte archivé' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger tx_account_open before insert on public.transactions
  for each row execute function public.check_account_open();

-- ---------------------------------------------------------------------------
-- Doublons : empreinte calculée en base (compte, date, type, montant,
-- description normalisée). Sert à signaler, jamais à supprimer seul.
-- ---------------------------------------------------------------------------
create or replace function public.normalize_description(d text)
returns text language sql immutable as $$
  select btrim(regexp_replace(translate(lower(coalesce(d, '')),
    'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœ', 'aaaaaaceeeeiiiinooooouuuuyyo'), '\s+', ' ', 'g'))
$$;

create or replace function public.set_dedupe_hash()
returns trigger language plpgsql as $$
begin
  new.dedupe_hash := md5(concat_ws('|', new.account_id, new.date, new.type, round(new.amount * 100)::bigint,
    public.normalize_description(new.description)));
  return new;
end $$;
create trigger tx_dedupe before insert or update on public.transactions
  for each row execute function public.set_dedupe_hash();
update public.transactions set description = description;

-- Une règle récurrente ne crée qu'une transaction par date
create unique index transactions_recurring_unique
  on public.transactions (recurring_rule_id, date) where recurring_rule_id is not null;

-- Paires de transactions identiques, en ignorant celles marquées « pas un doublon ».
alter table public.transactions add column not_duplicate boolean not null default false;

create or replace function public.possible_duplicates()
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(g order by g->>'date' desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'date', min(t.date), 'amount', min(t.amount), 'type', min(t.type), 'description', min(t.description),
      'account_id', (array_agg(t.account_id))[1],
      'ids', jsonb_agg(t.id order by t.created_at)) as g
    from public.transactions t
    where t.user_id = (select auth.uid()) and not t.not_duplicate
    group by t.dedupe_hash
    having count(*) > 1
  ) x
$$;
revoke execute on function public.possible_duplicates() from public, anon;
grant execute on function public.possible_duplicates() to authenticated;

-- ---------------------------------------------------------------------------
-- Récurrences : crée les transactions échues jusqu'à p_today (inclus).
-- Idempotent grâce à l'index unique (règle, date).
-- ---------------------------------------------------------------------------
create or replace function public.next_occurrence(d date, freq text)
returns date language sql immutable as $$
  select case freq
    when 'weekly' then d + 7
    when 'biweekly' then d + 14
    when 'monthly' then (d + interval '1 month')::date
    when 'yearly' then (d + interval '1 year')::date end
$$;

create or replace function public.apply_recurring(p_today date)
returns int language plpgsql security invoker set search_path = public as $$
declare
  r record;
  d date;
  n int := 0;
  guard int;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if p_today > current_date + 1 then raise exception 'date future' using errcode = '22023'; end if;
  for r in select rr.* from public.recurring_rules rr join public.accounts a on a.id = rr.account_id
           where rr.user_id = auth.uid() and rr.active and not a.archived and rr.next_date <= p_today
           for update of rr loop
    d := r.next_date; guard := 0;
    while d <= p_today and guard < 120 loop
      insert into public.transactions (user_id, account_id, category_id, type, amount, date, description, source, recurring_rule_id)
      values (r.user_id, r.account_id, r.category_id, r.type, r.amount, d, r.description, 'recurring', r.id)
      on conflict (recurring_rule_id, date) where recurring_rule_id is not null do nothing;
      if found then n := n + 1; end if;
      d := public.next_occurrence(d, r.frequency); guard := guard + 1;
    end loop;
    update public.recurring_rules set next_date = d where id = r.id;
  end loop;
  return n;
end $$;
revoke execute on function public.apply_recurring(date) from public, anon;
grant execute on function public.apply_recurring(date) to authenticated;

-- ---------------------------------------------------------------------------
-- Import CSV : chaque ligne reçoit un identifiant stable (contenu + rang
-- parmi les lignes identiques du fichier). Réimporter le même relevé
-- n'ajoute rien ; deux vraies dépenses identiques le même jour restent deux.
-- p_rows : [{date, amount (signé : + entrée, - sortie), description}]
-- ---------------------------------------------------------------------------
create or replace function public.import_transactions(p_account uuid, p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  uid uuid := auth.uid();
  acc record;
  row jsonb;
  amt numeric(14,2);
  d date;
  descr text;
  ext text;
  seen jsonb := '{}';
  base text;
  k int;
  inserted int := 0;
  skipped int := 0;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  select * into acc from public.accounts where id = p_account and user_id = uid;
  if not found then raise exception 'compte inconnu' using errcode = '22023'; end if;
  if acc.archived then raise exception 'compte archivé' using errcode = '23514'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 5000 then
    raise exception 'liste de lignes attendue (5000 au plus)' using errcode = '22023';
  end if;
  for row in select * from jsonb_array_elements(p_rows) loop
    d := (row->>'date')::date;
    amt := (row->>'amount')::numeric;
    descr := left(nullif(btrim(row->>'description'), ''), 300);
    if d is null or amt is null or amt = 0 then raise exception 'ligne invalide' using errcode = '22023'; end if;
    if d > current_date + 1 then raise exception 'date future dans le fichier' using errcode = '22023'; end if;
    base := md5(concat_ws('|', d, amt, public.normalize_description(descr)));
    k := coalesce((seen->>base)::int, 0) + 1;
    seen := seen || jsonb_build_object(base, k);
    ext := 'csv:' || base || ':' || k;
    -- Sur une carte de crédit, une sortie (achat) est une dépense, une entrée un remboursement.
    insert into public.transactions (user_id, account_id, type, amount, date, description, source, external_id)
    values (uid, p_account, case when amt > 0 then 'income' else 'expense' end, abs(amt), d, descr, 'manual', ext)
    on conflict (user_id, account_id, external_id) where external_id is not null do nothing;
    if found then inserted := inserted + 1; else skipped := skipped + 1; end if;
  end loop;
  return jsonb_build_object('inserted', inserted, 'skipped', skipped);
end $$;
revoke execute on function public.import_transactions(uuid, jsonb) from public, anon;
grant execute on function public.import_transactions(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Résumé des finances à une date, pour un mois donné. Les soldes excluent
-- les transactions datées après p_today.
-- ---------------------------------------------------------------------------
create or replace function public.finance_summary(p_today date, p_month date)
returns jsonb language sql stable security invoker set search_path = public as $$
  with
  uid as (select auth.uid() as id),
  m as (select date_trunc('month', p_month)::date as start, (date_trunc('month', p_month) + interval '1 month - 1 day')::date as stop),
  bal as (
    select a.id, a.name, a.type, a.institution, a.source, a.archived,
      (round(a.opening_balance * 100) + coalesce(sum(
        case when t.type = 'income' and t.account_id = a.id then 1
             when t.type in ('expense','transfer') and t.account_id = a.id then -1
             when t.type = 'transfer' and t.to_account_id = a.id then 1 end
        * round(t.amount * 100) * case when a.type in ('credit','liability') then -1 else 1 end), 0))::bigint as balance_cents
    from public.accounts a
    left join public.transactions t on (t.account_id = a.id or t.to_account_id = a.id) and t.date <= p_today
    where a.user_id = (select id from uid)
    group by a.id
  ),
  mt as (
    select t.* from public.transactions t, m
    where t.user_id = (select id from uid) and t.date between m.start and least(m.stop, p_today)
  ),
  spend as (
    select t.category_id, sum(round(t.amount * 100))::bigint as cents from mt t where t.type = 'expense' group by t.category_id
  )
  select jsonb_build_object(
    'today', p_today,
    'month', (select start from m),
    'accounts', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'type', type, 'institution', institution,
        'source', source, 'archived', archived, 'balance_cents', balance_cents) order by archived, type, name) from bal), '[]'::jsonb),
    'net_worth_cents', (select sum(case when type in ('credit','liability') then -balance_cents else balance_cents end)::bigint
        from bal where not archived),
    'income_cents', (select coalesce(sum(round(amount * 100)), 0)::bigint from mt where type = 'income'),
    'expense_cents', (select coalesce(sum(round(amount * 100)), 0)::bigint from mt where type = 'expense'),
    'tx_count', (select count(*) from mt),
    'by_category', coalesce((select jsonb_agg(jsonb_build_object('category_id', s.category_id, 'name', coalesce(c.name, 'Sans catégorie'),
        'cents', s.cents) order by s.cents desc) from spend s left join public.categories c on c.id = s.category_id), '[]'::jsonb),
    'budgets', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'category_id', b.category_id, 'name', c.name,
        'limit_cents', round(b.amount * 100)::bigint, 'spent_cents', coalesce(s.cents, 0)) order by c.name)
      from public.budgets b join public.categories c on c.id = b.category_id
      left join spend s on s.category_id = b.category_id
      where b.user_id = (select id from uid) and b.month = (select start from m)), '[]'::jsonb),
    'goals', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'target_cents', round(g.target_amount * 100)::bigint,
        'target_date', g.target_date, 'account_id', g.account_id, 'current_cents', b.balance_cents) order by g.created_at)
      from public.savings_goals g left join bal b on b.id = g.account_id
      where g.user_id = (select id from uid)), '[]'::jsonb),
    'debts', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'principal_cents', round(d.principal * 100)::bigint,
        'interest_rate', d.interest_rate, 'min_payment_cents', round(d.min_payment * 100)::bigint,
        'account_id', d.account_id, 'balance_cents', b.balance_cents) order by d.created_at)
      from public.debts d left join bal b on b.id = d.account_id
      where d.user_id = (select id from uid)), '[]'::jsonb),
    'upcoming', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'description', r.description, 'type', r.type,
        'amount_cents', round(r.amount * 100)::bigint, 'next_date', r.next_date, 'frequency', r.frequency) order by r.next_date)
      from public.recurring_rules r where r.user_id = (select id from uid) and r.active and r.next_date <= p_today + 30), '[]'::jsonb),
    'duplicates', jsonb_array_length(public.possible_duplicates()),
    'connections', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'provider', provider, 'institution_name', institution_name,
        'status', status, 'last_synced_at', last_synced_at)) from public.bank_connections where user_id = (select id from uid)), '[]'::jsonb)
  )
$$;
revoke execute on function public.finance_summary(date, date) from public, anon;
grant execute on function public.finance_summary(date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Rapport : revenus et dépenses des n derniers mois, mois par mois.
-- Les mois sans transaction sont renvoyés avec 0 et has_data = false.
-- ---------------------------------------------------------------------------
create or replace function public.finance_months(p_today date, p_months int)
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('month', to_char(mo, 'YYYY-MM'),
      'income_cents', coalesce(inc, 0), 'expense_cents', coalesce(exp, 0), 'has_data', n > 0) order by mo), '[]'::jsonb)
  from (
    select mo,
      sum(round(t.amount * 100)) filter (where t.type = 'income')::bigint as inc,
      sum(round(t.amount * 100)) filter (where t.type = 'expense')::bigint as exp,
      count(t.id) as n
    from generate_series(date_trunc('month', p_today) - make_interval(months => least(greatest(p_months, 1), 24) - 1),
                         date_trunc('month', p_today), interval '1 month') mo
    left join public.transactions t on t.user_id = (select auth.uid())
      and t.date >= mo and t.date < mo + interval '1 month' and t.date <= p_today
    group by mo
  ) x
$$;
revoke execute on function public.finance_months(date, int) from public, anon;
grant execute on function public.finance_months(date, int) to authenticated;
