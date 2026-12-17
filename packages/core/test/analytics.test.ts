import { describe, expect, it } from 'vitest';
import { analyticsModel, periodParam, summarize, type AnalyticsDay, type AnalyticsRaw } from '../src';

const day = (date: string, o: Partial<AnalyticsDay> = {}): AnalyticsDay => ({
  date, evening: false, morning: false, prayers: null, quran_min: null, workout: null, workout_min: null, cardio_min: null,
  water_ml: null, mood: null, sleep_h: null, sleep_quality: null, work_h: null, food: null, sleep_prep: null,
  tasks_done: 0, habits_done: null, income_cents: 0, expense_cents: 0, ...o,
});
const raw = (o: Partial<AnalyticsRaw>): AnalyticsRaw => ({
  today: '2026-12-17', days: 30, from: '2026-11-18', prev_from: '2026-10-19', series: [], habits: [], categories: [], weights: [],
  streaks: { checkin: 0, prayers: 0, workout: 0, best_prayers: 0, best_checkin: 0 }, goals_achieved: 0, tasks_open: 0, tasks_overdue: 0, first_date: null, ...o,
});

describe('analytique', () => {
  it('période : 30 par défaut, valeurs connues seulement', () => {
    expect(periodParam(undefined)).toBe(30);
    expect(periodParam('365')).toBe(365);
    expect(periodParam('14')).toBe(30);
  });
  it('vide : tout est null, rien d’inventé', () => {
    const m = analyticsModel(raw({}));
    expect(m.empty).toBe(true);
    expect(m.s.prayerRate).toBeNull();
    expect(m.s.mood).toBeNull();
    expect(m.s.income).toBeNull();
    expect(m.p).toBeNull();
    expect(m.buckets).toHaveLength(30);
    expect(m.buckets.every((b) => b.s.prayerRate === null)).toBe(true);
  });
  it('prières : taux sur les seuls soirs remplis', () => {
    const s = summarize([day('2026-12-16', { evening: true, prayers: 5 }), day('2026-12-17', { evening: true, prayers: 3 }), day('2026-12-15', { expense_cents: 500 })], 3);
    expect(s.prayerRate).toBeCloseTo(0.8);
    expect(s.fullPrayerDays).toBe(1);
    expect(s.expense).toBe(500);
    expect(s.savingsRate).toBeNull();
  });
  it('séances par semaine : jamais gonflé sur moins de 7 jours', () => {
    expect(summarize([day('2026-12-17', { workout: true })], 1).workoutsPerWeek).toBe(1);
  });
  it('compare à la période précédente et compte depuis la première donnée', () => {
    const m = analyticsModel(raw({
      first_date: '2026-11-01',
      series: [day('2026-11-01', { evening: true, prayers: 2 }), day('2026-12-17', { evening: true, prayers: 5 })],
    }));
    expect(m.s.prayerRate).toBe(1);
    expect(m.p?.prayerRate).toBeCloseTo(0.4);
    expect(m.tracked).toBe(30);
    const recent = analyticsModel(raw({ first_date: '2026-12-15', series: [day('2026-12-15', { evening: true }), day('2026-12-16', { evening: true })] }));
    expect(recent.tracked).toBe(3);
    expect(recent.coverage).toBeCloseTo(2 / 3);
    expect(recent.p).toBeNull();
  });
  it('regroupe par semaine (90) et par mois (365)', () => {
    expect(analyticsModel(raw({ days: 90, from: '2026-09-19', prev_from: '2026-06-21' })).buckets).toHaveLength(13);
    const y = analyticsModel(raw({ days: 365, from: '2025-12-18', prev_from: '2024-12-18' })).buckets;
    expect(y).toHaveLength(13);
    expect(y[0]!.start).toBe('2025-12-18');
    expect(y[0]!.end).toBe('2025-12-31');
    expect(y.at(-1)!.end).toBe('2026-12-17');
  });
  it('observations : seulement avec au moins 5 jours de chaque côté', () => {
    const few = Array.from({ length: 4 }, (_, i) => day(`2026-12-0${i + 1}`, { mood: 4, workout: true }));
    expect(analyticsModel(raw({ first_date: '2026-12-01', series: few })).observations).toHaveLength(0);
    const series = [
      ...Array.from({ length: 5 }, (_, i) => day(`2026-12-0${i + 1}`, { mood: 4, workout: true })),
      ...Array.from({ length: 5 }, (_, i) => day(`2026-12-1${i}`, { mood: 2, workout: false })),
    ];
    const o = analyticsModel(raw({ first_date: '2026-12-01', series })).observations;
    expect(o).toEqual([{ key: 'workout_mood', a: 4, b: 2, nA: 5, nB: 5 }]);
  });
});
