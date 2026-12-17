import { describe, expect, it } from 'vitest';
import {
  addDays, allPrayersStreak, balances, budgetUsage, findDuplicates, isISODate, isVisible, lastNDays,
  monthTotals, netWorth, prayerRate, todayIn, toCents, transactionInput, visibleQuestions, workoutStreak,
  type Account, type EveningCheckin, type Transaction,
} from '../src';

describe('dates', () => {
  it('valide les dates', () => {
    expect(isISODate('2026-12-17')).toBe(true);
    expect(isISODate('2026-02-30')).toBe(false);
    expect(isISODate('17/12/2026')).toBe(false);
  });
  it('change de mois et d’année', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
    expect(lastNDays('2026-12-17', 3)).toEqual(['2026-12-15', '2026-12-16', '2026-12-17']);
  });
  it('donne la date du jour à Toronto', () => {
    // 03:00 UTC le 18 = 22:00 la veille à Toronto
    expect(todayIn('America/Toronto', new Date('2026-12-18T03:00:00Z'))).toBe('2026-12-17');
  });
});

describe('prières et séries', () => {
  const all = { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true };
  const c: EveningCheckin[] = [
    { date: '2026-12-14', ...all, workout_done: true },
    { date: '2026-12-15', ...all, asr: false, workout_done: true },
    { date: '2026-12-16', ...all, workout_done: true },
    { date: '2026-12-17', ...all, workout_done: false },
  ];
  it('calcule le taux sur les jours saisis seulement', () => {
    const r = prayerRate(c, '2026-12-17', 7);
    expect(r.done).toBe(19);
    expect(r.possible).toBe(20);
    expect(r.daysWithData).toBe(4);
    expect(r.rate).toBeCloseTo(0.95);
    expect(r.perPrayer.asr).toBe(0.75);
  });
  it('renvoie null quand rien n’est saisi', () => {
    expect(prayerRate([], '2026-12-17', 7).rate).toBeNull();
  });
  it('compte la série des 5 prières', () => {
    expect(allPrayersStreak(c, '2026-12-17')).toBe(2);
  });
  it('part de la veille si aujourd’hui n’est pas saisi', () => {
    expect(workoutStreak(c.slice(0, 3), '2026-12-17')).toBe(3);
    expect(workoutStreak(c, '2026-12-17')).toBe(0);
  });
});

describe('finances', () => {
  const accounts: Account[] = [
    { id: 'chq', type: 'chequing', opening_balance: '1000.00' },
    { id: 'epa', type: 'savings', opening_balance: '0.00' },
    { id: 'visa', type: 'credit', opening_balance: '200.00' },
  ];
  const txs: Transaction[] = [
    { account_id: 'chq', type: 'income', amount: '2500.10', date: '2026-12-01', category_id: 'paie' },
    { account_id: 'chq', type: 'expense', amount: '0.10', date: '2026-12-02', category_id: 'epicerie' },
    { account_id: 'chq', type: 'expense', amount: '0.20', date: '2026-12-02', category_id: 'epicerie' },
    { account_id: 'visa', type: 'expense', amount: '150.00', date: '2026-12-03', category_id: 'epicerie' },
    { account_id: 'chq', to_account_id: 'epa', type: 'transfer', amount: '500.00', date: '2026-12-05' },
    { account_id: 'chq', to_account_id: 'visa', type: 'transfer', amount: '350.00', date: '2026-12-06' },
    { account_id: 'chq', type: 'expense', amount: '99.99', date: '2027-01-02', category_id: 'epicerie' },
  ];
  it('convertit en cents sans erreur d’arrondi', () => {
    expect(toCents('0.1') + toCents('0.2')).toBe(30);
    expect(toCents(19.99)).toBe(1999);
    expect(() => toCents('1,50')).toThrow();
  });
  it('calcule les soldes, y compris la carte de crédit', () => {
    const b = balances(accounts, txs, '2026-12-31');
    expect(b.get('chq')).toBe(264980); // 1000 + 2500.10 - 0.30 - 500 - 350
    expect(b.get('epa')).toBe(50000);
    expect(b.get('visa')).toBe(0); // 200 dû + 150 - 350 payé
  });
  it('calcule la valeur nette à une date', () => {
    expect(netWorth(accounts, txs, '2026-12-31')).toBe(314980);
    expect(netWorth(accounts, txs, '2026-11-30')).toBe(80000);
  });
  it('exclut les transferts des totaux du mois', () => {
    const m = monthTotals(txs, '2026-12');
    expect(m.income).toBe(250010);
    expect(m.expense).toBe(15030);
  });
  it('compare les dépenses au budget', () => {
    const [u] = budgetUsage(txs, [{ category_id: 'epicerie', amount: '400.00' }], '2026-12');
    expect(u).toMatchObject({ spent: 15030, remaining: 24970 });
  });
  it('repère les doublons', () => {
    const existing = [{ account_id: 'chq', type: 'expense' as const, amount: '12.50', date: '2026-12-10', description: 'Café  Dépôt' }];
    expect(findDuplicates(existing, { account_id: 'chq', type: 'expense', amount: 12.5, date: '2026-12-10', description: 'cafe depot' })).toHaveLength(1);
    expect(findDuplicates(existing, { account_id: 'chq', type: 'expense', amount: 12.5, date: '2026-12-11', description: 'cafe depot' })).toHaveLength(0);
  });
});

describe('validation', () => {
  const id1 = '3f1c2b4a-8d6e-4f7a-9b2c-1d3e5f7a9b0c';
  const id2 = '7a9b0c1d-3e5f-4a2b-8c6d-9e1f3a5b7c9d';
  it('accepte une dépense valide', () => {
    expect(transactionInput.safeParse({ account_id: id1, type: 'expense', amount: '12.50', date: '2026-12-17' }).success).toBe(true);
  });
  it('refuse un montant négatif ou un transfert sans destination', () => {
    expect(transactionInput.safeParse({ account_id: id1, type: 'expense', amount: '-3', date: '2026-12-17' }).success).toBe(false);
    expect(transactionInput.safeParse({ account_id: id1, type: 'transfer', amount: '3', date: '2026-12-17' }).success).toBe(false);
    expect(transactionInput.safeParse({ account_id: id1, to_account_id: id1, type: 'transfer', amount: '3', date: '2026-12-17' }).success).toBe(false);
    expect(transactionInput.safeParse({ account_id: id1, to_account_id: id2, type: 'transfer', amount: '3', date: '2026-12-17' }).success).toBe(true);
  });
});

describe('questions dynamiques', () => {
  const qs = [
    { key: 'workout_planned' },
    { key: 'workout_type', show_if: { question: 'workout_planned', equals: true } },
    { key: 'why_low', show_if: { any: [{ question: 'mood', lte: 2 }, { question: 'sleep_quality', lte: 2 }] } },
  ];
  it('affiche les questions selon les réponses', () => {
    expect(visibleQuestions(qs, {}).map((q) => q.key)).toEqual(['workout_planned']);
    expect(visibleQuestions(qs, { workout_planned: true, mood: 2 }).map((q) => q.key)).toEqual(['workout_planned', 'workout_type', 'why_low']);
    expect(isVisible({ question: 'mood', gte: 4 }, { mood: 'x' })).toBe(false);
  });
});

import { settingsInput } from '../src';
describe('paramètres', () => {
  const base = { display_name: ' Moza ', timezone: 'America/Toronto', theme: 'dark', height_cm: '178', morning_time: '06:45', evening_time: '21:30',
    morning_enabled: true, evening_enabled: false, task_reminders: true, weekly_report: true, monthly_report: false,
    bill_reminders: true, budget_alerts: true, goal_reminders: false, email_enabled: false, push_enabled: true };
  it('nettoie et valide', () => {
    const r = settingsInput.parse(base);
    expect(r.display_name).toBe('Moza');
    expect(r.height_cm).toBe(178);
    expect(settingsInput.parse({ ...base, display_name: '', height_cm: '' })).toMatchObject({ display_name: null, height_cm: null });
  });
  it('refuse un fuseau inconnu ou une heure hors quart d’heure', () => {
    expect(settingsInput.safeParse({ ...base, timezone: 'Mars/Olympus' }).success).toBe(false);
    expect(settingsInput.safeParse({ ...base, morning_time: '07:10' }).success).toBe(false);
    expect(settingsInput.safeParse({ ...base, height_cm: '20' }).success).toBe(false);
  });
});
