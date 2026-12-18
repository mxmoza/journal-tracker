'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  accountInput, budgetInput, debtInput, savingsGoalInput, mapCsv, recurringInput, toImportRows, transactionForm,
  type CsvMapping,
} from '@lifeos/core';
import { financeContext } from '@/lib/finance';

const str = (f: FormData, k: string) => String(f.get(k) ?? '');
/** Retour sur la page d'origine (champ caché « back », limité à /finance). */
function back(f: FormData, key: 'saved' | 'error', msg: string): never {
  const raw = str(f, 'back');
  const path = raw.startsWith('/finance') && !raw.includes('//') ? raw : '/finance';
  const sep = path.includes('?') ? '&' : '?';
  revalidatePath('/finance', 'layout');
  revalidatePath('/');
  redirect(`${path}${sep}${key}=${encodeURIComponent(msg)}`);
}
const fail = (f: FormData, m: string) => back(f, 'error', m);
const ok = (f: FormData, m: string) => back(f, 'saved', m);
const first = (e: { issues: { message: string }[] }, d: string) => e.issues[0]?.message ?? d;

// ---------------------------------------------------------------- comptes
export async function addAccount(f: FormData) {
  const p = accountInput.safeParse({ name: str(f, 'name'), type: str(f, 'type'), opening_balance: str(f, 'opening_balance'), institution: str(f, 'institution') });
  if (!p.success) return fail(f, first(p.error, 'Compte invalide'));
  const { supabase, uid } = await financeContext();
  const { error } = await supabase.from('accounts').insert({ ...p.data, user_id: uid });
  if (error) return fail(f, 'Ajout impossible : ' + error.message);
  await ok(f, 'Compte ajouté.');
}
export async function setAccountArchived(f: FormData) {
  const { supabase } = await financeContext();
  const archived = str(f, 'archived') === 'true';
  const { error } = await supabase.from('accounts').update({ archived }).eq('id', str(f, 'id'));
  if (error) return fail(f, 'Modification impossible : ' + error.message);
  await ok(f, archived ? 'Compte archivé. Ses transactions restent dans l’historique.' : 'Compte réactivé.');
}

// ----------------------------------------------------------- transactions
function readTx(f: FormData) {
  return transactionForm.safeParse({
    type: str(f, 'type'), account_id: str(f, 'account_id'), to_account_id: str(f, 'to_account_id'),
    category_id: str(f, 'category_id'), amount: str(f, 'amount'), date: str(f, 'date'), description: str(f, 'description'),
  });
}
export async function addTransaction(f: FormData) {
  const p = readTx(f);
  if (!p.success) return fail(f, first(p.error, 'Transaction invalide'));
  const { supabase, uid, today } = await financeContext();
  if (p.data.date > today) return fail(f, 'La date ne peut pas être dans le futur. Utilise une récurrence pour planifier.');
  const { error } = await supabase.from('transactions').insert({ ...p.data, user_id: uid });
  if (error) return fail(f, 'Ajout impossible : ' + error.message);
  await ok(f, 'Transaction ajoutée.');
}
export async function updateTransaction(f: FormData) {
  const p = readTx(f);
  if (!p.success) return fail(f, first(p.error, 'Transaction invalide'));
  const { supabase, today } = await financeContext();
  if (p.data.date > today) return fail(f, 'La date ne peut pas être dans le futur.');
  const { error } = await supabase.from('transactions').update(p.data).eq('id', str(f, 'id'));
  if (error) return fail(f, 'Modification impossible : ' + error.message);
  await ok(f, 'Transaction modifiée.');
}
export async function deleteTransaction(f: FormData) {
  const { supabase } = await financeContext();
  const { error } = await supabase.from('transactions').delete().eq('id', str(f, 'id'));
  if (error) return fail(f, 'Suppression impossible : ' + error.message);
  await ok(f, 'Transaction supprimée.');
}
export async function markNotDuplicate(f: FormData) {
  const ids = str(f, 'ids').split(',').filter(Boolean);
  const { supabase } = await financeContext();
  const { error } = await supabase.from('transactions').update({ not_duplicate: true }).in('id', ids);
  if (error) return fail(f, 'Modification impossible : ' + error.message);
  await ok(f, 'Noté : ce ne sont pas des doublons.');
}

// ------------------------------------------------------------- import CSV
export interface ImportState { ok: boolean; message: string | null }
export async function importCsv(_prev: ImportState, f: FormData): Promise<ImportState> {
  let rows: string[][]; let mapping: CsvMapping;
  try {
    rows = JSON.parse(str(f, 'rows')); mapping = JSON.parse(str(f, 'mapping'));
  } catch { return { ok: false, message: 'Fichier illisible, recharge la page.' }; }
  const account = str(f, 'account_id');
  if (!account) return { ok: false, message: 'Choisis le compte du relevé.' };
  const { supabase, today } = await financeContext();
  const parsed = mapCsv(rows, mapping, today); // revalidé côté serveur
  if (parsed.rows.length === 0) return { ok: false, message: 'Aucune ligne valide à importer.' };
  if (parsed.rows.length > 5000) return { ok: false, message: 'Maximum 5000 lignes par import.' };
  const { data, error } = await supabase.rpc('import_transactions', { p_account: account, p_rows: toImportRows(parsed.rows) });
  if (error) return { ok: false, message: 'Import impossible : ' + error.message };
  const r = data as { inserted: number; skipped: number };
  revalidatePath('/finance', 'layout');
  revalidatePath('/');
  const skipped = r.skipped ? ` ${r.skipped} déjà importée${r.skipped > 1 ? 's' : ''}, ignorée${r.skipped > 1 ? 's' : ''}.` : '';
  const bad = parsed.errors.length ? ` ${parsed.errors.length} ligne${parsed.errors.length > 1 ? 's' : ''} écartée${parsed.errors.length > 1 ? 's' : ''}.` : '';
  return { ok: true, message: `${r.inserted} transaction${r.inserted > 1 ? 's' : ''} ajoutée${r.inserted > 1 ? 's' : ''}.${skipped}${bad}` };
}

// ------------------------------------------------- budgets, objectifs, dettes
export async function saveBudget(f: FormData) {
  const p = budgetInput.safeParse({ category_id: str(f, 'category_id'), month: str(f, 'month'), amount: str(f, 'amount') });
  if (!p.success) return fail(f, first(p.error, 'Budget invalide'));
  const { supabase, uid } = await financeContext();
  const { error } = await supabase.from('budgets').upsert(
    { user_id: uid, category_id: p.data.category_id, month: `${p.data.month}-01`, amount: p.data.amount },
    { onConflict: 'user_id,category_id,month' },
  );
  if (error) return fail(f, 'Enregistrement impossible : ' + error.message);
  await ok(f, 'Budget enregistré.');
}
export async function copyBudgets(f: FormData) {
  const from = str(f, 'from'); const to = str(f, 'to');
  const { supabase, uid } = await financeContext();
  const { data, error } = await supabase.from('budgets').select('category_id, amount').eq('month', `${from}-01`);
  if (error) return fail(f, error.message);
  if (!data?.length) return fail(f, 'Aucun budget le mois précédent.');
  const { error: e2 } = await supabase.from('budgets').upsert(
    data.map((b) => ({ ...b, user_id: uid, month: `${to}-01` })), { onConflict: 'user_id,category_id,month', ignoreDuplicates: true },
  );
  if (e2) return fail(f, 'Copie impossible : ' + e2.message);
  await ok(f, 'Budgets du mois précédent copiés.');
}
export async function addGoal(f: FormData) {
  const p = savingsGoalInput.safeParse({ name: str(f, 'name'), target_amount: str(f, 'target_amount'), account_id: str(f, 'account_id'), target_date: str(f, 'target_date') });
  if (!p.success) return fail(f, first(p.error, 'Objectif invalide'));
  const { supabase, uid } = await financeContext();
  const { error } = await supabase.from('savings_goals').insert({ ...p.data, user_id: uid });
  if (error) return fail(f, 'Ajout impossible : ' + error.message);
  await ok(f, 'Objectif ajouté.');
}
export async function addDebt(f: FormData) {
  const p = debtInput.safeParse({ name: str(f, 'name'), principal: str(f, 'principal'), interest_rate: str(f, 'interest_rate'), min_payment: str(f, 'min_payment'), account_id: str(f, 'account_id') });
  if (!p.success) return fail(f, first(p.error, 'Dette invalide'));
  const { supabase, uid } = await financeContext();
  const { error } = await supabase.from('debts').insert({ ...p.data, user_id: uid });
  if (error) return fail(f, 'Ajout impossible : ' + error.message);
  await ok(f, 'Dette ajoutée.');
}
export async function addRecurring(f: FormData) {
  const p = recurringInput.safeParse({
    type: str(f, 'type'), account_id: str(f, 'account_id'), category_id: str(f, 'category_id'), amount: str(f, 'amount'),
    description: str(f, 'description'), frequency: str(f, 'frequency'), next_date: str(f, 'next_date'),
  });
  if (!p.success) return fail(f, first(p.error, 'Récurrence invalide'));
  const { supabase, uid } = await financeContext();
  const { error } = await supabase.from('recurring_rules').insert({ ...p.data, user_id: uid });
  if (error) return fail(f, 'Ajout impossible : ' + error.message);
  await ok(f, 'Récurrence ajoutée. Elle s’inscrit d’elle-même à chaque échéance.');
}
export async function setRecurringActive(f: FormData) {
  const { supabase } = await financeContext();
  const active = str(f, 'active') === 'true';
  const { error } = await supabase.from('recurring_rules').update({ active }).eq('id', str(f, 'id'));
  if (error) return fail(f, error.message);
  await ok(f, active ? 'Récurrence reprise.' : 'Récurrence en pause.');
}

const TABLES = { budget: 'budgets', goal: 'savings_goals', debt: 'debts', category: 'categories' } as const;
export async function deleteRow(f: FormData) {
  const t = TABLES[str(f, 'kind') as keyof typeof TABLES];
  if (!t) return fail(f, 'Élément inconnu.');
  const { supabase } = await financeContext();
  const { error } = await supabase.from(t).delete().eq('id', str(f, 'id'));
  if (error) return fail(f, 'Suppression impossible : ' + error.message);
  await ok(f, 'Supprimé.');
}
export async function addCategory(f: FormData) {
  const name = str(f, 'name').trim(); const kind = str(f, 'kind');
  if (!name || name.length > 60) return fail(f, 'Nom de catégorie invalide');
  if (kind !== 'income' && kind !== 'expense') return fail(f, 'Type invalide');
  const { supabase, uid } = await financeContext();
  const { error } = await supabase.from('categories').insert({ name, kind, user_id: uid });
  if (error) return fail(f, error.code === '23505' ? 'Cette catégorie existe déjà.' : 'Ajout impossible : ' + error.message);
  await ok(f, 'Catégorie ajoutée.');
}
export async function restoreCategories(f: FormData) {
  const { supabase } = await financeContext();
  const { error } = await supabase.rpc('restore_default_categories');
  if (error) return fail(f, error.message);
  await ok(f, 'Catégories par défaut remises.');
}
