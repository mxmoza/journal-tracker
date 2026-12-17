import { z } from 'zod';
import { addDays, type ISODate } from './dates';
import { isoDate } from './schemas';
import { monthRange } from './checkin';
import { normalizeAmount } from './finance';

/** Santé, tâches, objectifs et calendrier : formulaires et modèles. Tout part des données enregistrées. */

const num = (min: number, max: number, msg: string) =>
  z.string().transform((s) => (s.trim() === '' ? null : Number(normalizeAmount(s))))
    .pipe(z.number({ message: msg }).min(min, msg).max(max, msg).nullable());
const req = (min: number, max: number, msg: string) =>
  z.string().transform((s) => Number(normalizeAmount(s))).pipe(z.number({ message: msg }).min(min, msg).max(max, msg));
const int = (min: number, max: number, msg: string) => num(min, max, msg).refine((n) => n === null || Number.isInteger(n), msg);
const optText = (max: number) => z.string().trim().max(max).transform((s) => s || null);
const optDate = z.string().transform((s) => (s === '' ? null : s)).pipe(isoDate.nullable());

// ---------------------------------------------------------------- santé
export const WORKOUT_KINDS = { strength: 'Musculation', cardio: 'Cardio', mobility: 'Mobilité', sport: 'Sport', other: 'Autre' } as const;
export type WorkoutKind = keyof typeof WORKOUT_KINDS;

export const weighInInput = z.object({ date: isoDate, weight_kg: req(20, 400, 'Poids entre 20 et 400 kg'), body_fat_pct: num(2, 70, 'Masse grasse entre 2 et 70 %') });
export const nutritionInput = z.object({ date: isoDate, calories: int(0, 20000, 'Calories invalides'), protein_g: int(0, 1000, 'Protéines invalides') })
  .refine((n) => n.calories !== null || n.protein_g !== null, 'Saisis au moins les calories ou les protéines');
export const targetsInput = z.object({
  calories_target: int(500, 10000, 'Cible de calories entre 500 et 10 000'),
  protein_target_g: int(10, 500, 'Cible de protéines entre 10 et 500 g'),
  water_target_ml: int(250, 10000, 'Cible d’eau entre 250 et 10 000 ml'),
  height_cm: num(50, 260, 'Taille entre 50 et 260 cm'),
});

export const setInput = z.object({ exercise: z.string().trim().min(1).max(80), reps: int(0, 1000, 'Répétitions invalides'), weight_kg: num(0, 1000, 'Charge invalide') });
export const workoutInput = z.object({
  date: isoDate, kind: z.enum(['strength', 'cardio', 'mobility', 'sport', 'other']),
  duration_min: int(0, 1440, 'Durée invalide'), distance_km: num(0, 1000, 'Distance invalide'), calories: int(0, 20000, 'Calories invalides'),
  note: optText(2000), sets: z.array(setInput).max(200),
});
export type WorkoutInput = z.infer<typeof workoutInput>;

/** Lignes « exercice, séries × reps @ charge » saisies dans le formulaire → séries détaillées. */
export function expandSets(rows: { exercise: string; sets: string; reps: string; weight_kg: string }[]) {
  const out: { exercise: string; reps: string; weight_kg: string }[] = [];
  for (const r of rows) {
    if (!r.exercise.trim()) continue;
    const n = r.sets.trim() === '' ? 1 : Number(r.sets);
    if (!Number.isInteger(n) || n < 1 || n > 50) throw new Error(`Nombre de séries invalide pour ${r.exercise.trim()}`);
    for (let i = 0; i < n; i++) out.push({ exercise: r.exercise, reps: r.reps, weight_kg: r.weight_kg });
  }
  return out;
}

export interface HealthRaw {
  today: ISODate; from: ISODate;
  targets: { calories: number | null; protein_g: number | null; water_ml: number | null; height_cm: number | null } | null;
  weights: { date: ISODate; kg: number; body_fat_pct: number | null }[];
  latest_weight: { date: ISODate; kg: number } | null;
  workouts: { id: string; date: ISODate; kind: WorkoutKind; duration_min: number | null; distance_km: number | null; calories: number | null; note: string | null; sets: { exercise: string; reps: number | null; weight_kg: number | null }[]; volume_kg: number }[];
  workout_days: number; workout_minutes: number;
  nutrition: { date: ISODate; calories: number | null; protein_g: number | null }[];
  avg_calories: number | null; avg_protein_g: number | null;
  sleep: { date: ISODate; hours: number | null; quality: number | null }[];
  avg_sleep_hours: number | null;
  water: { date: ISODate; ml: number }[];
  avg_water_ml: number | null;
  cardio_minutes: number;
  today_nutrition: { calories: number | null; protein_g: number | null } | null;
}

/** Regroupe les séries identiques pour l'affichage : « Squat 3 × 5 @ 100 kg ». */
export function summarizeSets(sets: HealthRaw['workouts'][number]['sets']) {
  const out: { exercise: string; count: number; reps: number | null; weight_kg: number | null }[] = [];
  for (const s of sets) {
    const last = out[out.length - 1];
    const w = s.weight_kg === null ? null : Number(s.weight_kg);
    if (last && last.exercise === s.exercise && last.reps === s.reps && last.weight_kg === w) last.count++;
    else out.push({ exercise: s.exercise, count: 1, reps: s.reps, weight_kg: w });
  }
  return out;
}

export function healthModel(raw: HealthRaw) {
  const n = (x: number | string | null | undefined) => (x === null || x === undefined ? null : Number(x));
  const weights = raw.weights.map((w) => ({ ...w, kg: Number(w.kg) }));
  const first = weights[0]; const last = weights[weights.length - 1];
  const latest = raw.latest_weight ? { date: raw.latest_weight.date, kg: Number(raw.latest_weight.kg) } : null;
  const h = n(raw.targets?.height_cm);
  const days = Math.round((Date.parse(raw.today) - Date.parse(raw.from)) / 86400000) + 1;
  return {
    days,
    targets: { calories: n(raw.targets?.calories), protein_g: n(raw.targets?.protein_g), water_ml: n(raw.targets?.water_ml), height_cm: h },
    latest,
    bmi: latest && h ? Math.round((latest.kg / (h / 100) ** 2) * 10) / 10 : null,
    weightChange: first && last && weights.length >= 2 ? Math.round((last.kg - first.kg) * 10) / 10 : null,
    weights,
    workouts: raw.workouts.map((w) => ({ ...w, volume_kg: Number(w.volume_kg), groups: summarizeSets(w.sets) })),
    workoutDays: raw.workout_days,
    workoutMinutes: Number(raw.workout_minutes),
    perWeek: raw.workout_days ? Math.round((raw.workout_days / days) * 7 * 10) / 10 : 0,
    avgCalories: n(raw.avg_calories), avgProtein: n(raw.avg_protein_g),
    nutritionDays: raw.nutrition.length,
    avgSleep: n(raw.avg_sleep_hours), sleepDays: raw.sleep.filter((s) => s.hours !== null).length,
    avgWater: n(raw.avg_water_ml), waterDays: raw.water.length,
    cardioMinutes: Number(raw.cardio_minutes),
    today: raw.today_nutrition,
    sleep: raw.sleep.map((s) => ({ ...s, hours: n(s.hours) })),
  };
}
export type HealthModel = ReturnType<typeof healthModel>;

// --------------------------------------------------------------- tâches
export const PRIORITY_LABEL = { 1: 'Urgente', 2: 'Normale', 3: 'Basse', 4: 'Un jour' } as const;
export const RECURRENCE_LABEL = { daily: 'Chaque jour', weekly: 'Chaque semaine', monthly: 'Chaque mois' } as const;
const optUuid = z.string().transform((s) => (s === '' ? null : s)).pipe(z.uuid().nullable());
export const taskInput = z.object({
  title: z.string().trim().min(1, 'Donne un titre à la tâche').max(200),
  priority: z.coerce.number().int().min(1).max(4),
  due_date: optDate,
  recurrence: z.string().transform((s) => (s === '' ? null : s)).pipe(z.enum(['daily', 'weekly', 'monthly']).nullable()),
  project_id: optUuid, goal_id: optUuid, notes: optText(2000),
}).refine((t) => !t.recurrence || t.due_date, { message: 'Une tâche qui se répète a besoin d’une date', path: ['due_date'] });
export const projectInput = z.object({ name: z.string().trim().min(1, 'Donne un nom au projet').max(80), deadline: optDate });

export interface TaskRow { id: string; title: string; priority: number; due_date: ISODate | null; recurrence: string | null; project_id: string | null; goal_id: string | null; notes: string | null; done_at: string | null; done_on: ISODate | null }
export function groupTasks(tasks: TaskRow[], today: ISODate) {
  const open = tasks.filter((t) => !t.done_at);
  const by = (a: TaskRow, b: TaskRow) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || a.priority - b.priority || a.title.localeCompare(b.title);
  const week = addDays(today, 7);
  return {
    overdue: open.filter((t) => t.due_date && t.due_date < today).sort(by),
    today: open.filter((t) => t.due_date === today).sort(by),
    week: open.filter((t) => t.due_date && t.due_date > today && t.due_date <= week).sort(by),
    later: open.filter((t) => t.due_date && t.due_date > week).sort(by),
    someday: open.filter((t) => !t.due_date).sort(by),
    doneToday: tasks.filter((t) => t.done_on === today),
    openCount: open.length,
  };
}

// ------------------------------------------------------------ objectifs
export const AREA_LABEL = { faith: 'Foi', health: 'Santé', finance: 'Finances', work: 'Travail', personal: 'Personnel' } as const;
export const goalInput = z.object({
  title: z.string().trim().min(1, 'Donne un titre à l’objectif').max(120),
  horizon: z.enum(['short', 'long']),
  area: z.string().transform((s) => (s === '' ? null : s)).pipe(z.enum(['faith', 'health', 'finance', 'work', 'personal']).nullable()),
  metric: optText(40),
  start_value: z.string().transform((s) => (s.trim() === '' ? 0 : Number(normalizeAmount(s)))).pipe(z.number({ message: 'Valeur de départ invalide' })),
  target_value: z.string().transform((s) => (s.trim() === '' ? null : Number(normalizeAmount(s)))).pipe(z.number({ message: 'Cible invalide' }).nullable()),
  deadline: optDate,
}).transform((g) => ({ ...g, current_value: g.start_value, direction: g.target_value !== null && g.target_value < g.start_value ? 'down' as const : 'up' as const }));

export interface GoalRaw {
  id: string; title: string; horizon: 'short' | 'long'; area: keyof typeof AREA_LABEL | null; metric: string | null;
  start_value: number; target_value: number | null; current_value: number; direction: 'up' | 'down';
  deadline: ISODate | null; status: 'active' | 'achieved' | 'dropped'; achieved_at: string | null; days_left: number | null;
  tasks_open: number; tasks_done: number; updates: { value: number; note: string | null; at: string }[];
}
/** Avancement entre la valeur de départ et la cible, borné à [0, 1] ; null sans cible chiffrée. */
export function goalProgress(g: Pick<GoalRaw, 'start_value' | 'target_value' | 'current_value'>) {
  if (g.target_value === null) return null;
  const span = Number(g.target_value) - Number(g.start_value);
  if (span === 0) return 1;
  return Math.max(0, Math.min(1, (Number(g.current_value) - Number(g.start_value)) / span));
}

// ------------------------------------------------------------ calendrier
export type CalendarKind = 'task' | 'task_done' | 'checkin' | 'workout' | 'weigh_in' | 'transaction' | 'recurring' | 'goal' | 'project' | 'savings_goal';
export interface CalendarItem { date: ISODate; kind: CalendarKind; title: string; id: string; done?: boolean; type?: string; cents?: number; minutes?: number | null; priority?: number; status?: string }
export const CALENDAR_LABEL: Record<CalendarKind, string> = {
  task: 'Tâche', task_done: 'Tâche faite', checkin: 'Bilan', workout: 'Séance', weigh_in: 'Pesée', transaction: 'Récurrence inscrite',
  recurring: 'Prévu', goal: 'Échéance d’objectif', project: 'Échéance de projet', savings_goal: 'Objectif d’épargne',
};

/** Grille du mois (semaines complètes) avec les éléments de chaque jour. */
export function calendarGrid(month: string, items: CalendarItem[], today: ISODate, weekStart: 0 | 1 = 1) {
  const { from, to } = monthRange(month);
  const dow = new Date(`${from}T00:00:00Z`).getUTCDay();
  const start = addDays(from, -((dow - weekStart + 7) % 7));
  const byDate = new Map<string, CalendarItem[]>();
  for (const it of items) byDate.set(it.date, [...(byDate.get(it.date) ?? []), it]);
  const weeks: { date: ISODate; inMonth: boolean; isToday: boolean; items: CalendarItem[] }[][] = [];
  let day = start;
  while (day <= to) {
    const week = [];
    for (let i = 0; i < 7; i++) {
      week.push({ date: day, inMonth: day >= from && day <= to, isToday: day === today, items: byDate.get(day) ?? [] });
      day = addDays(day, 1);
    }
    weeks.push(week);
  }
  return { from: start, to: addDays(day, -1), weeks };
}
