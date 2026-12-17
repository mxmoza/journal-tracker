import { describe, expect, it } from 'vitest';
import { overviewModel, type OverviewRaw } from '../src';

const empty: OverviewRaw = {
  today: '2026-12-17', checkins_today: [], evening_checkins: [], tasks_open: [], tasks_overdue: 0, tasks_due_today: 0,
  tasks_done_today: 0, month_income_cents: 0, month_expense_cents: 0, accounts_count: 0, net_worth_cents: null,
  weight: null, weight_30d_ago: null, goals_active: 0, next_goal: null,
};

describe('aperçu', () => {
  it('sans données, rien n’est inventé', () => {
    const m = overviewModel(empty);
    expect(m.prayers.rate7).toBeNull();
    expect(m.prayers.streak).toBeNull();
    expect(m.workout.days7).toBeNull();
    expect(m.money.netWorth).toBeNull();
    expect(m.money.monthIncome).toBeNull();
    expect(m.weight).toBeNull();
    expect(m.prayers.week.every((d) => d.state === 'none')).toBe(true);
  });

  it('un compte à zéro affiche 0 $, pas un état vide', () => {
    expect(overviewModel({ ...empty, accounts_count: 1, net_worth_cents: 0 }).money.netWorth).toBe(0);
  });

  it('calcule la semaine, les séries et le poids', () => {
    const all = { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true };
    const m = overviewModel({
      ...empty,
      checkins_today: ['morning'],
      evening_checkins: [
        { date: '2026-12-14', ...all, workout_done: true },
        { date: '2026-12-15', ...all, asr: false, workout_done: false },
        { date: '2026-12-16', ...all, workout_done: true },
      ],
      weight: { date: '2026-12-16', kg: 80.9 },
      weight_30d_ago: { date: '2026-11-10', kg: 82.4 },
      next_goal: { title: 'Fonds', deadline: '2027-03-01', current: 1200, target: 5000 },
    });
    expect(m.checkins).toEqual({ morning: true, evening: false });
    expect(m.prayers.week.map((d) => d.state)).toEqual(['none', 'none', 'none', 'full', 'partial', 'full', 'none']);
    expect(m.prayers.streak).toBe(1);
    expect(m.prayers.rate7).toBeCloseTo(14 / 15);
    expect(m.workout.days7).toBe(2);
    expect(m.weight?.delta30).toBe(-1.5);
    expect(m.goals.next?.progress).toBeCloseTo(0.24);
  });
});
