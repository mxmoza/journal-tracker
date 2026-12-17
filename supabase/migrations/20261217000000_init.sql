-- LIFE OS : schéma initial (phase 0)
-- Chaque table porte user_id et la sécurité par ligne (RLS) limite tout accès
-- au propriétaire : user_id = auth.uid().
-- Aucun identifiant bancaire n'est stocké : bank_connections ne garde que
-- l'identifiant d'un secret Supabase Vault (jeton d'agrégateur), jamais un mot de passe.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Utilitaires
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Profil et préférences
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  timezone text not null default 'America/Toronto',
  currency char(3) not null default 'CAD',
  locale text not null default 'fr-CA',
  height_cm numeric(5,1) check (height_cm between 50 and 260),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.notification_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  morning_time time not null default '07:00',
  evening_time time not null default '21:30',
  morning_enabled boolean not null default true,
  evening_enabled boolean not null default true,
  task_reminders boolean not null default true,
  weekly_report boolean not null default true,
  monthly_report boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null,
  platform text not null check (platform in ('ios','android','web')),
  created_at timestamptz not null default now(),
  unique (user_id, token)
);

-- Profil et préférences créés à l'inscription
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  insert into public.notification_prefs (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Suivi quotidien
-- ---------------------------------------------------------------------------
create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  kind text not null default 'boolean' check (kind in ('boolean','count','duration')),
  target numeric,
  slot text not null default 'evening' check (slot in ('morning','evening')),
  active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  kind text not null check (kind in ('morning','evening')),
  mood smallint check (mood between 1 and 5),
  sleep_quality smallint check (sleep_quality between 1 and 5),
  sleep_hours numeric(4,2) check (sleep_hours between 0 and 24),
  fajr boolean, dhuhr boolean, asr boolean, maghrib boolean, isha boolean,
  quran_minutes int check (quran_minutes >= 0),
  workout_done boolean,
  cardio_minutes int check (cardio_minutes >= 0),
  water_ml int check (water_ml >= 0),
  answers jsonb not null default '{}'::jsonb,
  note text check (char_length(note) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, date, kind)
);

create table public.checkin_habits (
  checkin_id uuid not null references public.checkins(id) on delete cascade,
  habit_id uuid not null references public.habits(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  value numeric not null default 1,
  primary key (checkin_id, habit_id)
);

-- Questions dynamiques : show_if décrit la condition d'affichage,
-- ex. {"question":"workout_planned","equals":true}
create table public.questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  slot text not null check (slot in ('morning','evening')),
  key text not null check (key ~ '^[a-z0-9_]{1,40}$'),
  label text not null check (char_length(label) between 1 and 200),
  answer_type text not null check (answer_type in ('boolean','number','text','scale','choice')),
  options jsonb,
  show_if jsonb,
  sort_order int not null default 0,
  active boolean not null default true,
  unique (user_id, slot, key)
);

-- ---------------------------------------------------------------------------
-- Finances (montants en numeric, jamais en float)
-- ---------------------------------------------------------------------------
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  type text not null check (type in ('chequing','savings','credit','cash','investment','asset','liability')),
  currency char(3) not null default 'CAD',
  opening_balance numeric(14,2) not null default 0,
  institution text,
  source text not null default 'manual' check (source in ('manual','sync')),
  bank_connection_id uuid,
  external_id text,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  kind text not null check (kind in ('income','expense')),
  parent_id uuid references public.categories(id) on delete set null,
  unique (user_id, kind, name)
);

create table public.recurring_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  type text not null check (type in ('income','expense')),
  amount numeric(14,2) not null check (amount > 0),
  description text,
  frequency text not null check (frequency in ('weekly','biweekly','monthly','yearly')),
  next_date date not null,
  active boolean not null default true
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  to_account_id uuid references public.accounts(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  type text not null check (type in ('income','expense','transfer')),
  amount numeric(14,2) not null check (amount > 0),
  date date not null,
  description text check (char_length(description) <= 300),
  source text not null default 'manual' check (source in ('manual','sync','recurring')),
  external_id text,
  dedupe_hash text,
  recurring_rule_id uuid references public.recurring_rules(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((type = 'transfer') = (to_account_id is not null)),
  check (to_account_id is distinct from account_id)
);
create index transactions_user_date on public.transactions (user_id, date desc);
-- Une même transaction importée ne peut pas entrer deux fois
create unique index transactions_external_unique
  on public.transactions (user_id, account_id, external_id) where external_id is not null;
create index transactions_dedupe on public.transactions (user_id, dedupe_hash);

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount numeric(14,2) not null check (amount >= 0),
  unique (user_id, category_id, month)
);

create table public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  target_amount numeric(14,2) not null check (target_amount > 0),
  account_id uuid references public.accounts(id) on delete set null,
  target_date date,
  created_at timestamptz not null default now()
);

create table public.debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  account_id uuid references public.accounts(id) on delete set null,
  principal numeric(14,2) not null check (principal >= 0),
  interest_rate numeric(6,3) check (interest_rate >= 0),
  min_payment numeric(14,2),
  created_at timestamptz not null default now()
);

-- Connexion bancaire : seulement des références. Le jeton de l'agrégateur
-- (Flinks/Plaid) est dans Supabase Vault ; ici on garde son id.
-- Les utilisateurs peuvent lire et supprimer leurs connexions, pas les écrire :
-- seules les Edge Functions (service role) les créent.
create table public.bank_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('flinks','plaid')),
  institution_name text,
  vault_secret_id uuid,
  status text not null default 'active' check (status in ('active','reauth_required','revoked','error')),
  last_synced_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.accounts
  add constraint accounts_bank_connection_fk
  foreign key (bank_connection_id) references public.bank_connections(id) on delete set null;

-- ---------------------------------------------------------------------------
-- Santé
-- ---------------------------------------------------------------------------
create table public.weigh_ins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  weight_kg numeric(5,2) not null check (weight_kg between 20 and 400),
  body_fat_pct numeric(4,1) check (body_fat_pct between 2 and 70),
  source text not null default 'manual' check (source in ('manual','healthkit','health_connect')),
  unique (user_id, date)
);

create table public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  kind text not null check (kind in ('strength','cardio','mobility','sport','other')),
  duration_min int check (duration_min >= 0),
  distance_km numeric(6,2),
  calories int,
  note text,
  source text not null default 'manual' check (source in ('manual','healthkit','health_connect')),
  external_id text,
  created_at timestamptz not null default now()
);

create table public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  workout_id uuid not null references public.workouts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise text not null,
  set_no int not null check (set_no > 0),
  reps int check (reps >= 0),
  weight_kg numeric(6,2) check (weight_kg >= 0)
);

create table public.nutrition_days (
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  calories int check (calories >= 0),
  protein_g int check (protein_g >= 0),
  water_ml int check (water_ml >= 0),
  calories_target int,
  protein_target int,
  primary key (user_id, date)
);

-- ---------------------------------------------------------------------------
-- Productivité et objectifs
-- ---------------------------------------------------------------------------
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  status text not null default 'active' check (status in ('active','paused','done','archived')),
  deadline date,
  created_at timestamptz not null default now()
);

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  horizon text not null check (horizon in ('short','long')),
  area text check (area in ('faith','health','finance','work','personal')),
  metric text,
  target_value numeric,
  current_value numeric not null default 0,
  deadline date,
  status text not null default 'active' check (status in ('active','achieved','dropped')),
  achieved_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.goal_updates (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  value numeric not null,
  note text,
  created_at timestamptz not null default now()
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  goal_id uuid references public.goals(id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  priority smallint not null default 2 check (priority between 1 and 4),
  due_date date,
  remind_at timestamptz,
  recurrence text check (recurrence in ('daily','weekly','monthly')),
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index tasks_user_due on public.tasks (user_id, due_date) where done_at is null;

-- Agrégats quotidiens recalculés à partir des vraies données (jamais saisis)
create table public.daily_stats (
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  prayers_done smallint not null default 0 check (prayers_done between 0 and 5),
  workout_done boolean not null default false,
  habits_done int not null default 0,
  habits_total int not null default 0,
  tasks_done int not null default 0,
  income numeric(14,2) not null default 0,
  expense numeric(14,2) not null default 0,
  computed_at timestamptz not null default now(),
  primary key (user_id, date)
);

-- ---------------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------------
create trigger profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger checkins_updated before update on public.checkins
  for each row execute function public.set_updated_at();
create trigger notification_prefs_updated before update on public.notification_prefs
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Cohérence : une ligne enfant ne peut pointer que vers les lignes du même
-- utilisateur (sinon on pourrait rattacher une transaction au compte d'autrui).
-- ---------------------------------------------------------------------------
create or replace function public.assert_same_owner()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  ref_table text := tg_argv[0];
  ref_col text := tg_argv[1];
  ref_id uuid;
  owner uuid;
begin
  ref_id := (to_jsonb(new) ->> ref_col)::uuid;
  if ref_id is null then return new; end if;
  execute format('select user_id from public.%I where id = $1', ref_table) into owner using ref_id;
  if owner is distinct from new.user_id then
    raise exception 'reference %.% belongs to another user', ref_table, ref_col
      using errcode = '42501';
  end if;
  return new;
end $$;

create trigger tx_account_owner before insert or update on public.transactions
  for each row execute function public.assert_same_owner('accounts', 'account_id');
create trigger tx_to_account_owner before insert or update on public.transactions
  for each row execute function public.assert_same_owner('accounts', 'to_account_id');
create trigger tx_category_owner before insert or update on public.transactions
  for each row execute function public.assert_same_owner('categories', 'category_id');
create trigger rr_account_owner before insert or update on public.recurring_rules
  for each row execute function public.assert_same_owner('accounts', 'account_id');
create trigger budget_category_owner before insert or update on public.budgets
  for each row execute function public.assert_same_owner('categories', 'category_id');
create trigger ch_checkin_owner before insert or update on public.checkin_habits
  for each row execute function public.assert_same_owner('checkins', 'checkin_id');
create trigger ch_habit_owner before insert or update on public.checkin_habits
  for each row execute function public.assert_same_owner('habits', 'habit_id');
create trigger ws_workout_owner before insert or update on public.workout_sets
  for each row execute function public.assert_same_owner('workouts', 'workout_id');
create trigger gu_goal_owner before insert or update on public.goal_updates
  for each row execute function public.assert_same_owner('goals', 'goal_id');
create trigger task_project_owner before insert or update on public.tasks
  for each row execute function public.assert_same_owner('projects', 'project_id');
create trigger task_goal_owner before insert or update on public.tasks
  for each row execute function public.assert_same_owner('goals', 'goal_id');

-- ---------------------------------------------------------------------------
-- RLS : propriétaire seulement
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
create policy "own profile" on public.profiles
  for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

do $$
declare t text;
begin
  foreach t in array array[
    'notification_prefs','push_tokens','habits','checkins','checkin_habits','questions',
    'accounts','categories','recurring_rules','transactions','budgets','savings_goals','debts',
    'weigh_ins','workouts','workout_sets','nutrition_days',
    'projects','goals','goal_updates','tasks'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "own rows" on public.%I for all to authenticated
         using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- Connexions bancaires : lecture et suppression seulement pour l'utilisateur
alter table public.bank_connections enable row level security;
create policy "read own connections" on public.bank_connections
  for select to authenticated using (user_id = (select auth.uid()));
create policy "delete own connections" on public.bank_connections
  for delete to authenticated using (user_id = (select auth.uid()));
revoke update (vault_secret_id) on public.bank_connections from authenticated;

-- Statistiques : lecture seule pour l'utilisateur, écrites par le serveur
alter table public.daily_stats enable row level security;
create policy "read own stats" on public.daily_stats
  for select to authenticated using (user_id = (select auth.uid()));

-- Recalcule les agrégats d'un jour pour l'utilisateur courant, à partir des
-- données réellement enregistrées. Appelé par l'app après une saisie et par
-- la tâche planifiée du soir.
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
    (select count(*) from public.tasks where user_id = uid
      and done_at >= p_date::timestamptz and done_at < (p_date + 1)::timestamptz),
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

revoke execute on function public.refresh_daily_stats(date) from public, anon;
grant execute on function public.refresh_daily_stats(date) to authenticated;
