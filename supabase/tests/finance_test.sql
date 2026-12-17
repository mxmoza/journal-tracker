-- Finances (phase 3) : catégories, cohérence, doublons, récurrences, import, résumé.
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
  ('00000000-0000-0000-0000-0000000000f7', 'g@test.local'),
  ('00000000-0000-0000-0000-0000000000f8', 'h@test.local');

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f7');

select pg_temp.check((select count(*) = 23 from public.categories), 'inscription : 23 catégories par défaut');
select pg_temp.check((select count(*) = 0 from public.accounts) and (select count(*) = 0 from public.transactions), 'inscription : aucun compte ni montant');

-- Compte neuf : résumé vide, rien d'inventé
create temp table s0 as select public.finance_summary('2026-12-17', '2026-12-01') as j;
select pg_temp.check((select j->'net_worth_cents' = 'null'::jsonb and (j->>'income_cents')::int = 0 and j->'accounts' = '[]' from s0),
  'résumé vide : valeur nette absente, pas 0 $');

insert into public.accounts (id, user_id, name, type, opening_balance) values
  ('f7000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000f7', 'Chèques', 'chequing', 1000),
  ('f7000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000f7', 'Visa', 'credit', 0),
  ('f7000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000f7', 'CELI', 'savings', 500);

create temp table cat as select id, name from public.categories;
grant select on cat to authenticated;

-- Catégorie incompatible refusée
select pg_temp.check(pg_temp.fails(format($$insert into public.transactions (user_id, account_id, type, amount, date, category_id)
  values ('00000000-0000-0000-0000-0000000000f7','f7000000-0000-0000-0000-000000000001','income',10,'2026-12-01','%s')$$,
  (select id from cat where name = 'Épicerie')), '23514'), 'revenu classé dans une catégorie de dépense : refusé');

insert into public.transactions (user_id, account_id, to_account_id, type, amount, date, description, category_id) values
  ('00000000-0000-0000-0000-0000000000f7','f7000000-0000-0000-0000-000000000001', null, 'income', 3000, '2026-12-01', 'Paie', (select id from cat where name = 'Salaire')),
  ('00000000-0000-0000-0000-0000000000f7','f7000000-0000-0000-0000-000000000002', null, 'expense', 120.50, '2026-12-05', 'IGA', (select id from cat where name = 'Épicerie')),
  ('00000000-0000-0000-0000-0000000000f7','f7000000-0000-0000-0000-000000000002', null, 'expense', 120.50, '2026-12-05', 'iga ', (select id from cat where name = 'Épicerie')),
  ('00000000-0000-0000-0000-0000000000f7','f7000000-0000-0000-0000-000000000002', null, 'expense', 45, '2026-12-08', 'Café Résumé', (select id from cat where name = 'Restaurants')),
  ('00000000-0000-0000-0000-0000000000f7','f7000000-0000-0000-0000-000000000001', 'f7000000-0000-0000-0000-000000000002', 'transfer', 200, '2026-12-10', 'Paiement Visa', null),
  ('00000000-0000-0000-0000-0000000000f7','f7000000-0000-0000-0000-000000000001', 'f7000000-0000-0000-0000-000000000003', 'transfer', 300, '2026-12-11', 'Épargne', null),
  ('00000000-0000-0000-0000-0000000000f7','f7000000-0000-0000-0000-000000000001', null, 'expense', 999, '2026-12-28', 'Futur', null);

-- Doublons
select pg_temp.check((select jsonb_array_length(public.possible_duplicates()) = 1
  and jsonb_array_length(public.possible_duplicates()->0->'ids') = 2), 'doublon détecté malgré casse et espaces');
update public.transactions set not_duplicate = true where description = 'iga ';
select pg_temp.check((select public.possible_duplicates() = '[]'), 'marqué « pas un doublon » : plus signalé');

-- Résumé au 17 déc.
create temp table s1 as select public.finance_summary('2026-12-17', '2026-12-01') as j;
-- Chèques : 1000 + 3000 - 200 - 300 = 3500 ; Visa doit 120,50 × 2 + 45 - 200 = 86 ; CELI 800 ; nette = 3500 + 800 - 86 = 4214
select pg_temp.check((select (j->>'net_worth_cents')::bigint = 421400 from s1), 'valeur nette exacte, dépense future exclue');
select pg_temp.check((select j->'accounts' @> '[{"name":"Visa","balance_cents":8600},{"name":"CELI","balance_cents":80000},{"name":"Chèques","balance_cents":350000}]' from s1),
  'soldes : carte de crédit en montant dû, transferts appliqués');
select pg_temp.check((select (j->>'income_cents')::int = 300000 and (j->>'expense_cents')::int = 28600 from s1), 'mois : transferts exclus des revenus et dépenses');
select pg_temp.check((select j->'by_category'->0 @> '{"name":"Épicerie","cents":24100}' from s1), 'dépenses par catégorie');

-- Budgets
insert into public.budgets (user_id, category_id, month, amount) values
  ('00000000-0000-0000-0000-0000000000f7', (select id from cat where name = 'Épicerie'), '2026-12-01', 200);
select pg_temp.check((select public.finance_summary('2026-12-17', '2026-12-01')->'budgets' @> '[{"name":"Épicerie","limit_cents":20000,"spent_cents":24100}]'),
  'budget : dépassement visible');
select pg_temp.check(pg_temp.fails(format($$insert into public.budgets (user_id, category_id, month, amount)
  values ('00000000-0000-0000-0000-0000000000f7','%s','2026-12-01',100)$$, (select id from cat where name = 'Salaire')), '23514'),
  'budget sur une catégorie de revenu : refusé');

-- Objectif et dette liés à des comptes
insert into public.savings_goals (user_id, name, target_amount, account_id) values
  ('00000000-0000-0000-0000-0000000000f7', 'Fonds d’urgence', 5000, 'f7000000-0000-0000-0000-000000000003'),
  ('00000000-0000-0000-0000-0000000000f7', 'Voyage', 2000, null);
insert into public.debts (user_id, name, principal, interest_rate, account_id) values
  ('00000000-0000-0000-0000-0000000000f7', 'Visa', 41, 20.99, 'f7000000-0000-0000-0000-000000000002');
create temp table s2 as select public.finance_summary('2026-12-17', '2026-12-01') as j;
select pg_temp.check((select j->'goals' @> '[{"name":"Fonds d’urgence","current_cents":80000},{"name":"Voyage","current_cents":null}]' from s2),
  'objectif : progression depuis le solde réel, rien sans compte lié');
select pg_temp.check((select j->'debts' @> '[{"name":"Visa","balance_cents":8600}]' from s2), 'dette : solde réel du compte lié');

-- Récurrences
insert into public.recurring_rules (id, user_id, account_id, category_id, type, amount, description, frequency, next_date) values
  ('f7000000-0000-0000-0000-0000000000aa', '00000000-0000-0000-0000-0000000000f7', 'f7000000-0000-0000-0000-000000000001',
   (select id from cat where name = 'Logement'), 'expense', 1200, 'Loyer', 'monthly', '2026-10-01');
select pg_temp.check((select public.apply_recurring('2026-12-17') = 3), 'récurrence : 3 loyers échus créés (oct., nov., déc.)');
select pg_temp.check((select public.apply_recurring('2026-12-17') = 0), 'récurrence : relancer ne crée rien de plus');
select pg_temp.check((select next_date = '2027-01-01' from public.recurring_rules), 'récurrence : prochaine date avancée');
select pg_temp.check(pg_temp.fails($$select public.apply_recurring(current_date + 40)$$, '22023'), 'récurrence : pas de création dans le futur');

-- Import CSV idempotent
select pg_temp.check((select public.import_transactions('f7000000-0000-0000-0000-000000000001',
  '[{"date":"2026-12-12","amount":-4.5,"description":"Tim Hortons"},{"date":"2026-12-12","amount":-4.5,"description":"Tim Hortons"},{"date":"2026-12-13","amount":50,"description":"Virement Interac"}]')
  = '{"inserted":3,"skipped":0}'), 'import : 3 lignes, deux achats identiques gardés');
select pg_temp.check((select public.import_transactions('f7000000-0000-0000-0000-000000000001',
  '[{"date":"2026-12-12","amount":-4.5,"description":"Tim Hortons"},{"date":"2026-12-12","amount":-4.5,"description":"Tim Hortons"},{"date":"2026-12-13","amount":50,"description":"Virement Interac"},{"date":"2026-12-14","amount":-10,"description":"Nouveau"}]')
  = '{"inserted":1,"skipped":3}'), 'import : réimporter le relevé n’ajoute que la ligne nouvelle');
select pg_temp.check(pg_temp.fails($$select public.import_transactions('f7000000-0000-0000-0000-000000000001','[{"date":"2026-12-12","amount":0}]')$$, '22023'),
  'import : montant nul refusé');
select pg_temp.check(pg_temp.fails($$select public.import_transactions('f7000000-0000-0000-0000-000000000001','[{"date":"2099-01-01","amount":-1}]')$$, '22023'),
  'import : date future refusée');

-- Mois
create temp table fm as select public.finance_months('2026-12-17', 3) as j;
select pg_temp.check((select jsonb_array_length(j) = 3 and j->0 @> '{"month":"2026-10","expense_cents":120000,"has_data":true}' from fm),
  'mois : octobre = un loyer');
select pg_temp.check((select (j->2->>'expense_cents')::int = 28600 + 120000 + 900 + 1000 and (j->2->>'income_cents')::int = 305000 from fm),
  'mois : décembre exact, futur exclu');

-- Compte archivé
update public.accounts set archived = true where id = 'f7000000-0000-0000-0000-000000000003';
select pg_temp.check(pg_temp.fails($$insert into public.transactions (user_id, account_id, type, amount, date)
  values ('00000000-0000-0000-0000-0000000000f7','f7000000-0000-0000-0000-000000000003','income',1,'2026-12-14')$$, '23514'),
  'compte archivé : nouvelle transaction refusée');

-- Isolement
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f8');
select pg_temp.check((select public.finance_summary('2026-12-17', '2026-12-01')->'accounts' = '[]'), 'H : ne voit aucun compte de G');
select pg_temp.check(pg_temp.fails($$select public.import_transactions('f7000000-0000-0000-0000-000000000001','[{"date":"2026-12-12","amount":-1}]')$$, '22023'),
  'H : ne peut pas importer dans le compte de G');
select pg_temp.check((select public.apply_recurring('2026-12-17') = 0), 'H : ne déclenche pas les récurrences de G');
select pg_temp.check(pg_temp.fails(format($$insert into public.savings_goals (user_id, name, target_amount, account_id)
  values ('00000000-0000-0000-0000-0000000000f8','x',1,'f7000000-0000-0000-0000-000000000001')$$), '42501'),
  'H : ne peut pas lier un objectif au compte de G');

reset role;
set role anon;
select pg_temp.check(pg_temp.fails($$select public.finance_summary('2026-12-17','2026-12-01')$$, '42501'), 'anonyme : résumé refusé');
reset role;
