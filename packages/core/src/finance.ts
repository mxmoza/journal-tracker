import { z } from 'zod';
import { type ISODate, isISODate } from './dates';
import { amount, isoDate } from './schemas';
import type { AccountType } from './money';

/** Finances : formulaires, import CSV et lecture du résumé SQL. Montants en cents. */

export const ACCOUNT_TYPES: { value: AccountType; label: string; liability: boolean }[] = [
  { value: 'chequing', label: 'Chèques', liability: false },
  { value: 'savings', label: 'Épargne', liability: false },
  { value: 'credit', label: 'Carte de crédit', liability: true },
  { value: 'cash', label: 'Argent comptant', liability: false },
  { value: 'investment', label: 'Placements', liability: false },
  { value: 'asset', label: 'Autre actif', liability: false },
  { value: 'liability', label: 'Prêt ou autre dette', liability: true },
];
export const accountTypeLabel = (t: string) => ACCOUNT_TYPES.find((a) => a.value === t)?.label ?? t;

/** Montant saisi à la française ou à l'anglaise : « 1 234,56 », « 1,234.56 », « 12 $ ». */
export function normalizeAmount(s: string): string {
  let t = s.replace(/[\s\u00a0\u202f$]/g, '').replace(/CAD/i, '');
  if (t.includes(',') && t.includes('.')) {
    t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  } else if (t.includes(',')) {
    const parts = t.split(',');
    t = parts.length === 2 && parts[1]!.length <= 2 ? `${parts[0]}.${parts[1]}` : parts.join('');
  }
  return t;
}

const money = z.string().transform(normalizeAmount).pipe(amount);
const moneyOrZero = z.string().transform((s) => (s.trim() === '' ? '0' : normalizeAmount(s)))
  .pipe(z.string().regex(/^-?\d{1,12}(\.\d{1,2})?$/, 'Montant invalide'));
const optMoney = z.string().transform((s) => (s.trim() === '' ? null : normalizeAmount(s)))
  .pipe(z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, 'Montant invalide').nullable());
const optUuid = z.string().transform((s) => (s === '' ? null : s)).pipe(z.uuid().nullable());
const optDate = z.string().transform((s) => (s === '' ? null : s)).pipe(isoDate.nullable());
const name = (max: number, msg: string) => z.string().trim().min(1, msg).max(max);

export const accountInput = z.object({
  name: name(80, 'Donne un nom au compte'),
  type: z.enum(['chequing', 'savings', 'credit', 'cash', 'investment', 'asset', 'liability']),
  opening_balance: moneyOrZero,
  institution: z.string().trim().max(80).transform((s) => s || null),
});

/** Transaction saisie à la main ; les règles sont revérifiées en base. */
export const transactionForm = z.object({
  type: z.enum(['income', 'expense', 'transfer']),
  account_id: z.uuid('Choisis un compte'),
  to_account_id: optUuid,
  category_id: optUuid,
  amount: money,
  date: isoDate,
  description: z.string().trim().max(300).transform((s) => s || null),
}).superRefine((t, ctx) => {
  if (t.type === 'transfer' && !t.to_account_id) ctx.addIssue({ code: 'custom', message: 'Choisis le compte de destination' });
  if (t.type === 'transfer' && t.to_account_id === t.account_id) ctx.addIssue({ code: 'custom', message: 'Les deux comptes doivent être différents' });
}).transform((t) => (t.type === 'transfer' ? { ...t, category_id: null } : { ...t, to_account_id: null }));
export type TransactionForm = z.infer<typeof transactionForm>;

export const budgetInput = z.object({ category_id: z.uuid('Choisis une catégorie'), month: z.string().regex(/^\d{4}-\d{2}$/), amount: money });
export const savingsGoalInput = z.object({
  name: name(80, 'Donne un nom à l’objectif'), target_amount: money, account_id: optUuid, target_date: optDate,
});
export const debtInput = z.object({
  name: name(80, 'Donne un nom à la dette'), principal: moneyOrZero.refine((s) => !s.startsWith('-'), 'Montant invalide'),
  interest_rate: z.string().transform((s) => (s.trim() === '' ? null : Number(normalizeAmount(s))))
    .pipe(z.number().min(0).max(100).nullable()),
  min_payment: optMoney, account_id: optUuid,
});
export const recurringInput = z.object({
  type: z.enum(['income', 'expense']), account_id: z.uuid('Choisis un compte'), category_id: optUuid, amount: money,
  description: z.string().trim().max(300).transform((s) => s || null),
  frequency: z.enum(['weekly', 'biweekly', 'monthly', 'yearly']), next_date: isoDate,
});
export const FREQUENCY_LABEL = { weekly: 'Chaque semaine', biweekly: 'Toutes les deux semaines', monthly: 'Chaque mois', yearly: 'Chaque année' } as const;

// ---------------------------------------------------------------------------
// Import CSV (relevés des banques canadiennes)
// ---------------------------------------------------------------------------

/** Découpe un CSV : guillemets, séparateur , ; ou tabulation détecté sur la première ligne. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const first = src.split(/\r?\n/, 1)[0] ?? '';
  const count = (c: string) => first.split(c).length;
  const sep = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0]!;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell.trim()); cell = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

export type DateFormat = 'ymd' | 'dmy' | 'mdy';
export interface CsvMapping {
  hasHeader: boolean;
  date: number;
  description: number | null;
  /** Une colonne signée, ou deux colonnes sortie / entrée. */
  amount: number | null;
  debit: number | null;
  credit: number | null;
  dateFormat: DateFormat;
  /** Inverser le signe (certaines cartes de crédit exportent les achats en positif). */
  invert: boolean;
  /** Le fichier ne permet pas de trancher entre JJ/MM et MM/JJ : à confirmer. */
  ambiguousDate?: boolean;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

/** Devine les colonnes à partir de l'en-tête. L'utilisateur confirme toujours. */
export function guessMapping(rows: string[][]): CsvMapping {
  const head = (rows[0] ?? []).map(norm);
  const find = (...keys: string[]) => {
    const i = head.findIndex((h) => keys.some((k) => h === k || h.includes(k)));
    return i < 0 ? null : i;
  };
  const date = find('date', 'transaction date', 'date de transaction');
  const hasHeader = date !== null || head.some((h) => /[a-z]{3,}/.test(h) && !/\d/.test(h));
  const debit = find('debit', 'retrait', 'withdrawal', 'sortie');
  const credit = find('credit', 'depot', 'deposit', 'entree');
  const amount = debit !== null && credit !== null ? null : find('montant', 'amount', 'cad$', 'somme');
  const sample = rows.slice(hasHeader ? 1 : 0, 200).map((r) => r[date ?? 0] ?? '');
  const fmt = guessDateFormat(sample);
  return {
    hasHeader,
    date: date ?? 0,
    description: find('description', 'libelle', 'details', 'detail', 'marchand', 'merchant', 'payee', 'beneficiaire', 'memo'),
    amount: amount ?? (debit === null && credit === null ? 2 : null),
    debit: amount === null ? debit : null,
    credit: amount === null ? credit : null,
    dateFormat: fmt.format,
    invert: false,
    ambiguousDate: fmt.ambiguous,
  };
}

function guessDateFormat(samples: string[]): { format: DateFormat; ambiguous: boolean } {
  if (samples.some((s) => /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/.test(s.trim()))) return { format: 'ymd', ambiguous: false };
  const parts = samples.map((s) => s.trim().split(/[-/.\s]/).map(Number)).filter((p) => p.length >= 3);
  if (parts.some((p) => p[0]! > 12)) return { format: 'dmy', ambiguous: false };
  if (parts.some((p) => p[1]! > 12)) return { format: 'mdy', ambiguous: false };
  // Année à la fin, jours tous ≤ 12 : impossible de trancher. JJ/MM par défaut, signalé à l'utilisateur.
  return { format: 'dmy', ambiguous: parts.length > 0 };
}

export function parseDate(s: string, f: DateFormat): ISODate | null {
  const p = s.trim().split(/[-/.\s]/).filter(Boolean);
  if (p.length < 3) return null;
  const [a, b, c] = p as [string, string, string];
  const [y, m, d] = f === 'ymd' ? [a, b, c] : f === 'dmy' ? [c, b, a] : [c, a, b];
  const iso = `${y.length === 2 ? `20${y}` : y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  return isISODate(iso) ? iso : null;
}

/** Montant signé en cents ; « (12,00) » vaut -12. */
export function parseCsvAmount(s: string): number | null {
  const t = s.trim();
  if (t === '') return null;
  const neg = /^\(.*\)$/.test(t) || /^-/.test(t) || /-$/.test(t);
  const n = normalizeAmount(t.replace(/[()]/g, '').replace(/^-|-$/g, ''));
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(n)) return null;
  const [i, d = ''] = n.split('.');
  const cents = Number(i) * 100 + Number(d.padEnd(2, '0'));
  return neg ? -cents : cents;
}

export interface CsvRow { line: number; date: ISODate; amount_cents: number; description: string | null }
export interface CsvResult { rows: CsvRow[]; errors: { line: number; message: string }[] }

/** Convertit les lignes en transactions signées (+ entrée, - sortie). Rien n'est deviné en silence. */
export function mapCsv(rows: string[][], m: CsvMapping, today: ISODate): CsvResult {
  const out: CsvResult = { rows: [], errors: [] };
  rows.slice(m.hasHeader ? 1 : 0).forEach((r, i) => {
    const line = i + (m.hasHeader ? 2 : 1);
    const date = parseDate(r[m.date] ?? '', m.dateFormat);
    if (!date) return out.errors.push({ line, message: `Date illisible : « ${r[m.date] ?? ''} »` });
    if (date > today) return out.errors.push({ line, message: 'Date dans le futur' });
    let cents: number | null;
    if (m.amount !== null) cents = parseCsvAmount(r[m.amount] ?? '');
    else {
      const out_ = parseCsvAmount(r[m.debit ?? -1] ?? '');
      const in_ = parseCsvAmount(r[m.credit ?? -1] ?? '');
      cents = out_ === null && in_ === null ? null : (in_ ? Math.abs(in_) : 0) - (out_ ? Math.abs(out_) : 0);
    }
    if (cents === null) return out.errors.push({ line, message: 'Montant illisible' });
    if (cents === 0) return out.errors.push({ line, message: 'Montant nul' });
    if (m.invert) cents = -cents;
    const desc = m.description === null ? '' : (r[m.description] ?? '').replace(/\s+/g, ' ').trim();
    out.rows.push({ line, date, amount_cents: cents, description: desc ? desc.slice(0, 300) : null });
  });
  return out;
}

/** Lignes prêtes pour import_transactions (montants en dollars, signés). */
export const toImportRows = (rows: CsvRow[]) =>
  rows.map((r) => ({ date: r.date, amount: r.amount_cents / 100, description: r.description }));

// ---------------------------------------------------------------------------
// Résumé (fonction SQL finance_summary)
// ---------------------------------------------------------------------------

export interface FinanceSummaryRaw {
  today: ISODate;
  month: ISODate;
  accounts: { id: string; name: string; type: AccountType; institution: string | null; source: string; archived: boolean; balance_cents: number }[];
  net_worth_cents: number | null;
  income_cents: number;
  expense_cents: number;
  tx_count: number;
  by_category: { category_id: string | null; name: string; cents: number }[];
  budgets: { id: string; category_id: string; name: string; limit_cents: number; spent_cents: number }[];
  goals: { id: string; name: string; target_cents: number; target_date: ISODate | null; account_id: string | null; current_cents: number | null }[];
  debts: { id: string; name: string; principal_cents: number; interest_rate: number | null; min_payment_cents: number | null; account_id: string | null; balance_cents: number | null }[];
  upcoming: { id: string; description: string | null; type: 'income' | 'expense'; amount_cents: number; next_date: ISODate; frequency: keyof typeof FREQUENCY_LABEL }[];
  duplicates: number;
  connections: { id: string; provider: string; institution_name: string | null; status: string; last_synced_at: string | null }[];
}

export function financeModel(raw: FinanceSummaryRaw) {
  const open = raw.accounts.filter((a) => !a.archived);
  const liab = (t: AccountType) => t === 'credit' || t === 'liability';
  const assets = open.filter((a) => !liab(a.type)).reduce((n, a) => n + Number(a.balance_cents), 0);
  const liabilities = open.filter((a) => liab(a.type)).reduce((n, a) => n + Number(a.balance_cents), 0);
  const income = Number(raw.income_cents);
  const expense = Number(raw.expense_cents);
  return {
    hasAccounts: open.length > 0,
    accounts: open.map((a) => ({ ...a, balance_cents: Number(a.balance_cents), liability: liab(a.type) })),
    archived: raw.accounts.filter((a) => a.archived),
    netWorth: raw.net_worth_cents === null ? null : Number(raw.net_worth_cents),
    assets: open.length ? assets : null,
    liabilities: open.length ? liabilities : null,
    month: {
      income, expense, net: income - expense, txCount: raw.tx_count,
      savingsRate: income > 0 ? (income - expense) / income : null,
    },
    byCategory: raw.by_category.map((c) => ({ ...c, cents: Number(c.cents), share: expense > 0 ? Number(c.cents) / expense : 0 })),
    budgets: raw.budgets.map((b) => {
      const limit = Number(b.limit_cents); const spent = Number(b.spent_cents);
      return { ...b, limit_cents: limit, spent_cents: spent, remaining: limit - spent, ratio: limit > 0 ? spent / limit : null, over: spent > limit };
    }),
    goals: raw.goals.map((g) => ({
      ...g, target_cents: Number(g.target_cents), current_cents: g.current_cents === null ? null : Number(g.current_cents),
      progress: g.current_cents === null ? null : Math.max(0, Math.min(1, Number(g.current_cents) / Number(g.target_cents))),
    })),
    debts: raw.debts.map((d) => ({ ...d, owed_cents: d.balance_cents === null ? Number(d.principal_cents) : Number(d.balance_cents), linked: d.account_id !== null })),
    upcoming: raw.upcoming.map((u) => ({ ...u, amount_cents: Number(u.amount_cents) })),
    duplicates: raw.duplicates,
    connections: raw.connections,
  };
}
export type FinanceModel = ReturnType<typeof financeModel>;

export interface MonthPoint { month: string; income_cents: number; expense_cents: number; has_data: boolean }
