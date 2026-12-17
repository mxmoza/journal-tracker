import { describe, expect, it } from 'vitest';
import {
  type DailyQuestion, type DayRaw, type Habit, dayModel, habitInput, monthModel, parseCheckin, questionInput, questionKey, sanitizeAnswers,
} from '../src';

const Q: DailyQuestion[] = [
  { key: 'work_hours', slot: 'evening', label: 'Heures', answer_type: 'number' },
  { key: 'work_focus', slot: 'evening', label: 'Focus', answer_type: 'scale', show_if: { question: 'work_hours', gte: 0.5 } },
  { key: 'food_quality', slot: 'evening', label: 'Repas', answer_type: 'scale' },
  { key: 'food_note', slot: 'evening', label: 'Note repas', answer_type: 'text', show_if: { question: 'food_quality', lte: 2 } },
  { key: 'energy', slot: 'evening', label: 'Énergie', answer_type: 'choice', options: ['basse', 'haute'] },
  { key: 'workout_planned', slot: 'morning', label: 'Sport prévu', answer_type: 'boolean' },
  { key: 'workout_plan', slot: 'morning', label: 'Lequel', answer_type: 'text', show_if: { question: 'workout_planned', equals: true } },
  { key: 'plan_detail', slot: 'morning', label: 'Détail', answer_type: 'text', show_if: { question: 'workout_plan', equals: 'Jambes' } },
];
const H: Habit[] = [
  { id: '11111111-1111-4111-8111-111111111111', name: 'Lecture', kind: 'duration', target: 20, slot: 'evening', active: true },
  { id: '22222222-2222-4222-8222-222222222222', name: 'Vitamines', kind: 'boolean', target: null, slot: 'morning', active: true },
  { id: '33333333-3333-4333-8333-333333333333', name: 'Ancienne', kind: 'boolean', target: null, slot: 'evening', active: false },
];

describe('réponses', () => {
  it('convertit les types et retire les réponses aux questions masquées', () => {
    expect(sanitizeAnswers(Q, 'evening', { work_hours: '7,5', work_focus: '4', food_quality: 4, food_note: 'pizza', energy: 'haute' }))
      .toEqual({ work_hours: 7.5, work_focus: 4, food_quality: 4, energy: 'haute' });
    expect(sanitizeAnswers(Q, 'evening', { work_hours: 0, work_focus: 5, food_quality: 1, food_note: '  pizza ' }))
      .toEqual({ work_hours: 0, food_quality: 1, food_note: 'pizza' });
  });
  it('refuse les valeurs hors limites et les questions de l’autre créneau', () => {
    expect(sanitizeAnswers(Q, 'evening', { food_quality: 6, energy: 'moyenne', workout_planned: true, inconnue: 1 })).toEqual({});
  });
  it('masque en cascade', () => {
    expect(sanitizeAnswers(Q, 'morning', { workout_planned: false, workout_plan: 'Jambes', plan_detail: 'squat' })).toEqual({ workout_planned: false });
    expect(sanitizeAnswers(Q, 'morning', { workout_planned: true, workout_plan: 'Jambes', plan_detail: 'squat' }))
      .toEqual({ workout_planned: true, workout_plan: 'Jambes', plan_detail: 'squat' });
  });
});

describe('bilan', () => {
  const ctx = { today: '2026-12-17', questions: Q, habits: H };
  it('prépare un bilan du soir', () => {
    const r = parseCheckin({ kind: 'evening', date: '2026-12-17',
      fields: { fajr: true, asr: false, quran_minutes: 10, water_ml: null, note: '  ok ' },
      answers: { work_hours: 8 }, habits: { [H[0]!.id]: 25, [H[1]!.id]: 1, [H[2]!.id]: 1 } }, ctx);
    expect(r).toEqual({ ok: true, payload: { p_kind: 'evening', p_date: '2026-12-17',
      p_fields: { fajr: true, asr: false, quran_minutes: 10, note: 'ok' }, p_answers: { work_hours: 8 }, p_habits: { [H[0]!.id]: 25 } } });
  });
  it('refuse un jour à venir, un champ du mauvais créneau et une échelle hors limites', () => {
    expect(parseCheckin({ kind: 'evening', date: '2026-12-18', fields: {}, answers: {}, habits: {} }, ctx).ok).toBe(false);
    expect(parseCheckin({ kind: 'morning', date: '2026-12-17', fields: { fajr: true }, answers: {}, habits: {} }, ctx).ok).toBe(false);
    expect(parseCheckin({ kind: 'morning', date: '2026-12-17', fields: { mood: 7 }, answers: {}, habits: {} }, ctx).ok).toBe(false);
  });
});

describe('personnalisation', () => {
  it('habitude', () => {
    expect(habitInput.parse({ name: ' Lecture ', kind: 'duration', target: '20', slot: 'evening' })).toEqual({ name: 'Lecture', kind: 'duration', target: 20, slot: 'evening' });
    expect(habitInput.parse({ name: 'Eau', kind: 'boolean', target: '5', slot: 'morning' }).target).toBeNull();
    expect(habitInput.safeParse({ name: '', kind: 'boolean', target: '', slot: 'morning' }).success).toBe(false);
  });
  it('question', () => {
    expect(questionInput.parse({ label: 'Énergie', slot: 'evening', answer_type: 'choice', options: 'basse, haute, basse' }))
      .toEqual({ label: 'Énergie', slot: 'evening', answer_type: 'choice', options: ['basse', 'haute'], show_if: null });
    expect(questionInput.safeParse({ label: 'X', slot: 'evening', answer_type: 'choice', options: 'seule' }).success).toBe(false);
    expect(questionInput.parse({ label: 'Lequel ?', slot: 'morning', answer_type: 'text', depends_on: 'workout_planned' }).show_if)
      .toEqual({ question: 'workout_planned', equals: true });
    expect(questionKey('Énergie du soir !', [])).toBe('energie_du_soir');
    expect(questionKey('Énergie', ['energie', 'energie_2'])).toBe('energie_3');
  });
});

describe('journée et historique', () => {
  it('journée vide puis remplie', () => {
    const raw: DayRaw = { date: '2026-12-16', morning: null, evening: null, habit_values: {}, habits: H.filter((h) => h.active), questions: Q };
    const m = dayModel(raw, '2026-12-17');
    expect(m.prayersDone).toBeNull();
    expect(m.next).toBe('2026-12-17');
    expect(m.habits.evening.map((h) => h.value)).toEqual([0]);
    expect(dayModel({ ...raw, date: '2026-12-17' }, '2026-12-17').next).toBeNull();
    const filled = dayModel({ ...raw, habit_values: { [H[0]!.id]: 30 },
      evening: { fajr: true, dhuhr: true, asr: null, maghrib: true, isha: false } as never }, '2026-12-17');
    expect(filled.prayersDone).toBe(3);
    expect(filled.habits.evening[0]!.value).toBe(30);
  });
  it('mois : grille complète et stats sur les seuls jours saisis', () => {
    const m = monthModel('2026-12', [
      { date: '2026-12-15', morning: false, evening: true, prayers: 0, workout: false, mood: null, habits_done: 1 },
      { date: '2026-12-17', morning: true, evening: true, prayers: 5, workout: true, mood: 4, habits_done: 2 },
      { date: '2026-12-16', morning: true, evening: false, prayers: null, workout: false, mood: null, habits_done: 0 },
    ], '2026-12-17');
    expect(m.weeks[0]![0]!.date).toBe('2026-11-30');
    expect(m.weeks.every((w) => w.length === 7)).toBe(true);
    expect(m.weeks.at(-1)!.at(-1)!.date).toBe('2027-01-03');
    expect(m.summary).toEqual({ daysLogged: 3, eveningDays: 2, prayerRate: 0.5, workoutDays: 1 });
    expect(m.next).toBeNull();
    expect(m.prev).toBe('2026-11');
    expect(m.weeks.flat().find((c) => c.date === '2026-12-18')!.future).toBe(true);
    const empty = monthModel('2026-11', [], '2026-12-17', 0);
    expect(empty.summary.prayerRate).toBeNull();
    expect(empty.next).toBe('2026-12');
    expect(new Date(`${empty.weeks[0]![0]!.date}T00:00:00Z`).getUTCDay()).toBe(0);
  });
});
