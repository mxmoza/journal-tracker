import type { ISODate } from './dates';

/**
 * Calculs en cents entiers : jamais d'addition de nombres à virgule sur des montants.
 * Postgres renvoie numeric(14,2) sous forme de chaîne, d'où l'acceptation des deux.
 */
export type Amount = string | number;

export function toCents(a: Amount): number {
  const s = typeof a === 'number' ? a.toFixed(2) : a.trim();
  const m = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) throw new Error(`Montant invalide : ${a}`);
  const cents = Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0'));
  return m[1] ? -cents : cents;
}

export const fromCents = (c: number) => c / 100;

export type AccountType = 'chequing' | 'savings' | 'credit' | 'cash' | 'investment' | 'asset' | 'liability';
export const LIABILITY_TYPES: ReadonlySet<AccountType> = new Set(['credit', 'liability']);

export interface Account {
  id: string;
  type: AccountType;
  opening_balance: Amount;
  archived?: boolean;
}

export interface Transaction {
  id?: string;
  account_id: string;
  to_account_id?: string | null;
  type: 'income' | 'expense' | 'transfer';
  amount: Amount;
  date: ISODate;
  category_id?: string | null;
}

/**
 * Solde de chaque compte, en cents. Pour un compte de crédit ou un passif,
 * le solde représente ce qui est dû : une dépense l'augmente, un paiement le réduit.
 */
export function balances(accounts: Account[], txs: Transaction[], asOf?: ISODate): Map<string, number> {
  const kind = new Map(accounts.map((a) => [a.id, a.type]));
  const out = new Map(accounts.map((a) => [a.id, toCents(a.opening_balance)]));
  const sign = (id: string) => (LIABILITY_TYPES.has(kind.get(id)!) ? -1 : 1);
  for (const t of txs) {
    if (asOf && t.date > asOf) continue;
    const c = toCents(t.amount);
    if (!out.has(t.account_id)) continue;
    if (t.type === 'income') out.set(t.account_id, out.get(t.account_id)! + sign(t.account_id) * c);
    else out.set(t.account_id, out.get(t.account_id)! - sign(t.account_id) * c);
    if (t.type === 'transfer' && t.to_account_id && out.has(t.to_account_id)) {
      out.set(t.to_account_id, out.get(t.to_account_id)! + sign(t.to_account_id) * c);
    }
  }
  return out;
}

/** Valeur nette en cents : actifs moins passifs. */
export function netWorth(accounts: Account[], txs: Transaction[], asOf?: ISODate): number {
  const b = balances(accounts, txs, asOf);
  let total = 0;
  for (const a of accounts) {
    const v = b.get(a.id) ?? 0;
    total += LIABILITY_TYPES.has(a.type) ? -v : v;
  }
  return total;
}

/** Revenus et dépenses d'un mois (AAAA-MM), transferts exclus. */
export function monthTotals(txs: Transaction[], month: string) {
  let income = 0;
  let expense = 0;
  for (const t of txs) {
    if (!t.date.startsWith(month)) continue;
    if (t.type === 'income') income += toCents(t.amount);
    else if (t.type === 'expense') expense += toCents(t.amount);
  }
  return { income, expense, net: income - expense, savingsRate: income > 0 ? (income - expense) / income : null };
}

/** Dépenses du mois par catégorie comparées au budget. */
export function budgetUsage(txs: Transaction[], budgets: { category_id: string; amount: Amount }[], month: string) {
  const spent = new Map<string, number>();
  for (const t of txs) {
    if (t.type !== 'expense' || !t.category_id || !t.date.startsWith(month)) continue;
    spent.set(t.category_id, (spent.get(t.category_id) ?? 0) + toCents(t.amount));
  }
  return budgets.map((b) => {
    const limit = toCents(b.amount);
    const used = spent.get(b.category_id) ?? 0;
    return { category_id: b.category_id, limit, spent: used, remaining: limit - used, ratio: limit > 0 ? used / limit : null };
  });
}

/**
 * Empreinte de détection de doublons : même compte, même date, même montant,
 * même description normalisée. Sert à signaler, pas à supprimer.
 */
export function dedupeKey(t: Transaction & { description?: string | null }): string {
  const desc = (t.description ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
  return [t.account_id, t.date, t.type, toCents(t.amount), desc].join('|');
}

export function findDuplicates<T extends Transaction & { description?: string | null }>(existing: T[], incoming: T): T[] {
  const k = dedupeKey(incoming);
  return existing.filter((e) => dedupeKey(e) === k);
}

export function formatCAD(cents: number, locale = 'fr-CA'): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: 'CAD' }).format(cents / 100);
}
