import { describe, expect, it } from 'vitest';
import {
  calendarGrid, expandSets, goalInput, goalProgress, groupTasks, healthModel, nutritionInput, summarizeSets, taskInput,
  weighInInput, workoutInput, type HealthRaw, type TaskRow,
} from '../src';

const today = '2026-12-17';

describe('santé', () => {
  it('pesée et nutrition à la française', () => {
    expect(weighInInput.parse({ date: today, weight_kg: '80,9', body_fat_pct: '' })).toEqual({ date: today, weight_kg: 80.9, body_fat_pct: null });
    expect(weighInInput.safeParse({ date: today, weight_kg: '8', body_fat_pct: '' }).success).toBe(false);
    expect(nutritionInput.safeParse({ date: today, calories: '', protein_g: '' }).success).toBe(false);
    expect(nutritionInput.parse({ date: today, calories: '2 200', protein_g: '' })).toMatchObject({ calories: 2200, protein_g: null });
  });
  it('séries : lignes « 3 × 8 » développées, lignes vides ignorées', () => {
    const sets = expandSets([{ exercise: 'Squat', sets: '3', reps: '5', weight_kg: '100' }, { exercise: ' ', sets: '2', reps: '', weight_kg: '' }]);
    expect(sets).toHaveLength(3);
    const w = workoutInput.parse({ date: today, kind: 'strength', duration_min: '55', distance_km: '', calories: '', note: '', sets });
    expect(w.sets[0]).toEqual({ exercise: 'Squat', reps: 5, weight_kg: 100 });
    expect(() => expandSets([{ exercise: 'X', sets: '0', reps: '', weight_kg: '' }])).toThrow();
    expect(summarizeSets([{ exercise: 'Squat', reps: 5, weight_kg: 100 }, { exercise: 'Squat', reps: 5, weight_kg: 100 }, { exercise: 'Dips', reps: 12, weight_kg: null }]))
      .toEqual([{ exercise: 'Squat', count: 2, reps: 5, weight_kg: 100 }, { exercise: 'Dips', count: 1, reps: 12, weight_kg: null }]);
  });
  it('modèle : vide = null, pas de zéro inventé', () => {
    const raw: HealthRaw = {
      today, from: '2026-11-18', targets: { calories: null, protein_g: null, water_ml: null, height_cm: 180 }, weights: [], latest_weight: null,
      workouts: [], workout_days: 0, workout_minutes: 0, nutrition: [], avg_calories: null, avg_protein_g: null, sleep: [],
      avg_sleep_hours: null, water: [], avg_water_ml: null, cardio_minutes: 0, today_nutrition: null,
    };
    const m = healthModel(raw);
    expect([m.latest, m.bmi, m.weightChange, m.avgSleep, m.avgCalories]).toEqual([null, null, null, null, null]);
    expect(m.days).toBe(30);
    const m2 = healthModel({ ...raw, weights: [{ date: '2026-11-20', kg: 82.4, body_fat_pct: null }, { date: '2026-12-16', kg: 80.9, body_fat_pct: null }],
      latest_weight: { date: '2026-12-16', kg: 80.9 }, workout_days: 12 });
    expect(m2.weightChange).toBe(-1.5);
    expect(m2.bmi).toBe(25);
    expect(m2.perWeek).toBe(2.8);
  });
});

describe('tâches', () => {
  it('une tâche récurrente demande une date', () => {
    expect(taskInput.safeParse({ title: 'Revue', priority: '2', due_date: '', recurrence: 'weekly', project_id: '', goal_id: '', notes: '' }).success).toBe(false);
  });
  it('regroupe : en retard, aujourd’hui, semaine, plus tard, sans date', () => {
    const t = (id: string, due: string | null, extra: Partial<TaskRow> = {}): TaskRow => ({ id, title: id, priority: 2, due_date: due, recurrence: null, project_id: null, goal_id: null, notes: null, done_at: null, done_on: null, ...extra });
    const g = groupTasks([t('a', '2026-12-10'), t('b', today), t('c', '2026-12-20'), t('d', '2027-02-01'), t('e', null), t('f', today, { done_at: 'x', done_on: today })], today);
    expect([g.overdue, g.today, g.week, g.later, g.someday].map((l) => l.map((x) => x.id))).toEqual([['a'], ['b'], ['c'], ['d'], ['e']]);
    expect(g.doneToday.map((x) => x.id)).toEqual(['f']);
    expect(g.openCount).toBe(5);
  });
});

describe('objectifs', () => {
  it('sens déduit de la cible, avancement borné', () => {
    const g = goalInput.parse({ title: 'Poids', horizon: 'short', area: 'health', metric: 'kg', start_value: '82', target_value: '78', deadline: '' });
    expect(g.direction).toBe('down');
    expect(goalProgress({ start_value: 82, target_value: 78, current_value: 80 })).toBe(0.5);
    expect(goalProgress({ start_value: 0, target_value: 5000, current_value: 6000 })).toBe(1);
    expect(goalProgress({ start_value: 0, target_value: null, current_value: 3 })).toBeNull();
  });
});

describe('calendrier', () => {
  it('grille complète, lundi en premier, éléments au bon jour', () => {
    const c = calendarGrid('2026-12', [{ date: today, kind: 'task', title: 'Garage', id: '1' }], today, 1);
    expect(c.from).toBe('2026-11-30');
    expect(c.weeks.every((w) => w.length === 7)).toBe(true);
    const cell = c.weeks.flat().find((d) => d.date === today)!;
    expect(cell.isToday && cell.items[0]!.title).toBe('Garage');
    expect(calendarGrid('2026-12', [], today, 0).from).toBe('2026-11-29');
  });
});
