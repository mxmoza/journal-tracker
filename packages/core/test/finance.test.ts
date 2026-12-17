import { describe, expect, it } from 'vitest';
import {
  normalizeAmount, parseCsv, guessMapping, mapCsv, parseCsvAmount, parseDate, transactionForm,
  accountInput, financeModel, toImportRows, type FinanceSummaryRaw,
} from '../src';

const today = '2026-12-17';

describe('montants', () => {
  it('lit les formats français et anglais', () => {
    expect(normalizeAmount('1 234,56 $')).toBe('1234.56');
    expect(normalizeAmount('1,234.56')).toBe('1234.56');
    expect(normalizeAmount('1.234,56')).toBe('1234.56');
    expect(normalizeAmount('12,5')).toBe('12.5');
    expect(parseCsvAmount('(12,00)')).toBe(-1200);
    expect(parseCsvAmount('-45.10')).toBe(-4510);
    expect(parseCsvAmount('abc')).toBeNull();
  });
});

describe('dates CSV', () => {
  it('suit le format choisi', () => {
    expect(parseDate('2026-12-01', 'ymd')).toBe('2026-12-01');
    expect(parseDate('01/12/2026', 'dmy')).toBe('2026-12-01');
    expect(parseDate('12/01/2026', 'mdy')).toBe('2026-12-01');
    expect(parseDate('31/02/2026', 'dmy')).toBeNull();
  });
});

describe('import CSV', () => {
  it('relevé avec une colonne signée et point-virgule', () => {
    const csv = '\uFEFFDate;Description;Montant\n2026-12-01;"Épicerie, Metro";-45,10\n2026-12-02;Paie;1 500,00\n2026-12-20;Futur;-1\n';
    const rows = parseCsv(csv);
    expect(rows[1]).toEqual(['2026-12-01', 'Épicerie, Metro', '-45,10']);
    const m = guessMapping(rows);
    expect(m).toMatchObject({ hasHeader: true, date: 0, description: 1, amount: 2 });
    const r = mapCsv(rows, m, today);
    expect(r.rows.map((x) => x.amount_cents)).toEqual([-4510, 150000]);
    expect(r.errors).toEqual([{ line: 4, message: 'Date dans le futur' }]);
    expect(toImportRows(r.rows)[0]).toEqual({ date: '2026-12-01', amount: -45.1, description: 'Épicerie, Metro' });
  });
  it('relevé avec colonnes retrait et dépôt', () => {
    const rows = parseCsv('Date,Description,Retrait,Dépôt\n15/11/2026,Hydro,120.00,\n16/11/2026,Remboursement,,30.00\n');
    const m = guessMapping(rows);
    expect(m).toMatchObject({ amount: null, debit: 2, credit: 3, dateFormat: 'dmy' });
    expect(mapCsv(rows, m, today).rows.map((x) => [x.date, x.amount_cents])).toEqual([['2026-11-15', -12000], ['2026-11-16', 3000]]);
  });
  it('dates ambiguës (JJ/MM ou MM/JJ) : signalées, JJ/MM par défaut', () => {
    const rows = parseCsv('Date de transaction;Description;Retrait;Dépôt\n01/12/2026;"PAIE, EMPLOYEUR";;2 100,00\n03/12/2026;IGA;87,45;\n');
    const m = guessMapping(rows);
    expect(m).toMatchObject({ dateFormat: 'dmy', ambiguousDate: true, debit: 2, credit: 3 });
    expect(mapCsv(rows, m, today).rows.map((r) => [r.date, r.amount_cents])).toEqual([['2026-12-01', 210000], ['2026-12-03', -8745]]);
  });
  it('signale les montants illisibles sans les deviner', () => {
    const rows = parseCsv('Date,Description,Amount\n2026-12-01,X,abc\n2026-12-01,Y,0\n');
    expect(mapCsv(rows, guessMapping(rows), today).errors.map((e) => e.message)).toEqual(['Montant illisible', 'Montant nul']);
  });
});

describe('formulaires', () => {
  const acc = '11111111-1111-4111-8111-111111111111';
  const acc2 = '22222222-2222-4222-8222-222222222222';
  it('transfert sans catégorie, comptes différents', () => {
    const ok = transactionForm.safeParse({ type: 'transfer', account_id: acc, to_account_id: acc2, category_id: acc2, amount: '50', date: today, description: '' });
    expect(ok.success && ok.data.category_id).toBe(null);
    expect(transactionForm.safeParse({ type: 'transfer', account_id: acc, to_account_id: acc, category_id: '', amount: '50', date: today, description: '' }).success).toBe(false);
    expect(transactionForm.safeParse({ type: 'expense', account_id: acc, to_account_id: '', category_id: '', amount: '0', date: today, description: '' }).success).toBe(false);
  });
  it('compte avec solde négatif permis', () => {
    expect(accountInput.parse({ name: 'Visa', type: 'credit', opening_balance: '', institution: '' })).toMatchObject({ opening_balance: '0', institution: null });
    expect(accountInput.parse({ name: 'X', type: 'chequing', opening_balance: '-12,5', institution: 'Desjardins' }).opening_balance).toBe('-12.5');
  });
});

describe('financeModel', () => {
  const raw: FinanceSummaryRaw = {
    today, month: '2026-12-01',
    accounts: [
      { id: 'a', name: 'Chèques', type: 'chequing', institution: null, source: 'manual', archived: false, balance_cents: 100000 },
      { id: 'b', name: 'Visa', type: 'credit', institution: null, source: 'manual', archived: false, balance_cents: 20000 },
    ],
    net_worth_cents: 80000, income_cents: 200000, expense_cents: 50000, tx_count: 4,
    by_category: [{ category_id: 'c', name: 'Épicerie', cents: 50000 }],
    budgets: [{ id: 'x', category_id: 'c', name: 'Épicerie', limit_cents: 40000, spent_cents: 50000 }],
    goals: [{ id: 'g', name: 'Voyage', target_cents: 200000, target_date: null, account_id: 'a', current_cents: 100000 },
      { id: 'h', name: 'Libre', target_cents: 1000, target_date: null, account_id: null, current_cents: null }],
    debts: [], upcoming: [], duplicates: 0, connections: [],
  };
  it('calcule à partir des vraies valeurs, sans en inventer', () => {
    const m = financeModel(raw);
    expect(m.assets).toBe(100000);
    expect(m.liabilities).toBe(20000);
    expect(m.month.savingsRate).toBe(0.75);
    expect(m.budgets[0]).toMatchObject({ over: true, remaining: -10000 });
    expect(m.goals.map((g) => g.progress)).toEqual([0.5, null]);
    const empty = financeModel({ ...raw, accounts: [], net_worth_cents: null, income_cents: 0, expense_cents: 0, by_category: [], budgets: [], goals: [] });
    expect([empty.netWorth, empty.assets, empty.month.savingsRate]).toEqual([null, null, null]);
  });
});
