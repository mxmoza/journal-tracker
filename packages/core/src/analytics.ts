import { addDays, type ISODate } from './dates';

/**
 * Analytique : tout part des lignes renvoyées par la fonction SQL `analytics()`.
 * Une valeur sans donnée reste null (« pas de donnée »), jamais 0.
 */
export const PERIODS = [7, 30, 90, 365] as const;
export type Period = (typeof PERIODS)[number];
export const PERIOD_LABEL: Record<Period, string> = { 7: '7 jours', 30: '30 jours', 90: '90 jours', 365: '12 mois' };
export function periodParam(s: string | undefined): Period {
  const n = Number(s);
  return (PERIODS as readonly number[]).includes(n) ? (n as Period) : 30;
}

export interface AnalyticsDay {
  date: ISODate; evening: boolean; morning: boolean;
  prayers: number | null; quran_min: number | null; workout: boolean | null; workout_min: number | null; cardio_min: number | null;
  water_ml: number | null; mood: number | null; sleep_h: number | null; sleep_quality: number | null;
  work_h: number | null; food: number | null; sleep_prep: boolean | null;
  tasks_done: number; habits_done: number | null; income_cents: number; expense_cents: number;
}
export interface AnalyticsRaw {
  today: ISODate; days: Period; from: ISODate; prev_from: ISODate;
  series: AnalyticsDay[];
  habits: { id: string; name: string; done: number; possible: number }[];
  categories: { name: string; cents: number; prev_cents: number }[];
  weights: { date: ISODate; kg: number }[];
  streaks: { checkin: number; prayers: number; workout: number; best_prayers: number; best_checkin: number };
  goals_achieved: number; tasks_open: number; tasks_overdue: number; first_date: ISODate | null;
}

export interface Metric { value: number | null; prev: number | null; n: number }
const nums = (xs: (number | null | undefined)[]) => xs.filter((x): x is number => x !== null && x !== undefined).map(Number);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Les indicateurs d'une tranche de jours ; null quand rien n'a été saisi. */
export function summarize(days: AnalyticsDay[], length: number) {
  const ev = days.filter((d) => d.evening);
  const prayers = nums(ev.map((d) => d.prayers));
  const workoutDays = days.filter((d) => d.workout === true).length;
  const workoutKnown = days.some((d) => d.workout !== null);
  const prep = ev.map((d) => d.sleep_prep).filter((x): x is boolean => x !== null);
  const income = sum(days.map((d) => Number(d.income_cents)));
  const expense = sum(days.map((d) => Number(d.expense_cents)));
  const hasMoney = days.some((d) => Number(d.income_cents) || Number(d.expense_cents));
  return {
    evenings: ev.length,
    mornings: days.filter((d) => d.morning).length,
    prayerRate: prayers.length ? sum(prayers) / (5 * prayers.length) : null,
    fullPrayerDays: prayers.length ? prayers.filter((p) => p === 5).length : null,
    quranMinutes: ev.length ? sum(nums(ev.map((d) => d.quran_min))) : null,
    workoutDays: workoutKnown ? workoutDays : null,
    workoutsPerWeek: workoutKnown ? workoutDays / (Math.max(length, 7) / 7) : null,
    workoutMinutes: workoutKnown ? sum(nums(days.map((d) => d.workout_min))) : null,
    mood: avg(nums(days.map((d) => d.mood))),
    sleep: avg(nums(days.map((d) => d.sleep_h))),
    water: avg(nums(days.map((d) => d.water_ml))),
    workHours: avg(nums(days.map((d) => d.work_h))),
    food: avg(nums(days.map((d) => d.food))),
    sleepPrepRate: prep.length ? prep.filter(Boolean).length / prep.length : null,
    tasksDone: sum(days.map((d) => d.tasks_done)),
    income: hasMoney ? income : null,
    expense: hasMoney ? expense : null,
    savingsRate: hasMoney && income > 0 ? (income - expense) / income : null,
  };
}
export type Summary = ReturnType<typeof summarize>;

export interface Bucket { start: ISODate; end: ISODate; label: string; days: AnalyticsDay[]; s: Summary }

/** Découpe la période : par jour (7 et 30), par semaine (90), par mois (365). */
export function buckets(raw: AnalyticsRaw, cur: AnalyticsDay[]): Bucket[] {
  const out: Bucket[] = [];
  const fmtDay = (d: ISODate) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));
  const push = (start: ISODate, end: ISODate, label: string) => {
    const days = cur.filter((d) => d.date >= start && d.date <= end);
    const len = Math.round((Date.parse(end) - Date.parse(start)) / 864e5) + 1;
    out.push({ start, end, label, days, s: summarize(days, len) });
  };
  if (raw.days <= 30) {
    for (let d = raw.from; d <= raw.today; d = addDays(d, 1)) push(d, d, fmtDay(d));
  } else if (raw.days === 90) {
    for (let d = raw.from; d <= raw.today; d = addDays(d, 7)) {
      const e = addDays(d, 6) > raw.today ? raw.today : addDays(d, 6);
      push(d, e, `sem. du ${fmtDay(d)}`);
    }
  } else {
    let d = raw.from;
    while (d <= raw.today) {
      const [y, m] = d.split('-').map(Number) as [number, number];
      const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
      const e = addDays(next, -1) > raw.today ? raw.today : addDays(next, -1);
      push(d, e, new Intl.DateTimeFormat('fr-CA', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)));
      d = next;
    }
  }
  return out;
}

/** Comparaison d'humeur entre deux groupes de jours, seulement avec assez de jours de chaque côté. */
export interface Observation { key: 'workout_mood' | 'sleep_mood' | 'prayers_mood'; a: number; b: number; nA: number; nB: number }
export const MIN_OBS = 5;
function compareMood(days: AnalyticsDay[], key: Observation['key'], pick: (d: AnalyticsDay) => boolean | null): Observation | null {
  const withMood = days.filter((d) => d.mood !== null);
  const A = nums(withMood.filter((d) => pick(d) === true).map((d) => d.mood));
  const B = nums(withMood.filter((d) => pick(d) === false).map((d) => d.mood));
  if (A.length < MIN_OBS || B.length < MIN_OBS) return null;
  return { key, a: avg(A)!, b: avg(B)!, nA: A.length, nB: B.length };
}

export function analyticsModel(raw: AnalyticsRaw) {
  const cur = raw.series.filter((d) => d.date >= raw.from);
  const prev = raw.series.filter((d) => d.date < raw.from);
  // Jours comptés : depuis la première donnée si elle est récente, pour ne pas diluer les moyennes.
  const start = raw.first_date && raw.first_date > raw.from ? raw.first_date : raw.from;
  const tracked = raw.first_date ? Math.round((Date.parse(raw.today) - Date.parse(start)) / 864e5) + 1 : 0;
  const s = summarize(cur, Math.max(tracked, 1));
  const prevStart = raw.first_date && raw.first_date > raw.prev_from ? raw.first_date : raw.prev_from;
  const p = raw.first_date && raw.first_date < raw.from
    ? summarize(prev, Math.round((Date.parse(raw.from) - Date.parse(prevStart)) / 864e5)) : null;
  const byDay = new Map(cur.map((d) => [d.date, d]));
  const obs = [
    compareMood(cur, 'workout_mood', (d) => d.workout),
    // Sommeil de la nuit précédente : il est noté dans le bilan du matin du même jour
    compareMood(cur, 'sleep_mood', (d) => (d.sleep_h === null ? null : Number(d.sleep_h) >= 7)),
    // Prières de la veille comparées à l'humeur du matin suivant
    compareMood(cur, 'prayers_mood', (d) => { const y = byDay.get(addDays(d.date, -1)); return y?.prayers == null ? null : y.prayers === 5; }),
  ].filter((o): o is Observation => o !== null);
  const w = raw.weights.map((x) => ({ date: x.date, kg: Number(x.kg) }));
  return {
    days: raw.days, from: raw.from, today: raw.today,
    empty: cur.length === 0 && w.length === 0,
    tracked, coverage: tracked ? cur.filter((d) => d.evening).length / tracked : null,
    s, p,
    buckets: buckets(raw, cur),
    habits: raw.habits.map((h) => ({ ...h, rate: h.possible ? h.done / h.possible : null })),
    categories: raw.categories.filter((c) => c.cents > 0).slice(0, 8).map((c) => ({ ...c, delta: c.prev_cents > 0 ? (c.cents - c.prev_cents) / c.prev_cents : null })),
    weights: w,
    weightChange: w.length >= 2 ? w[w.length - 1]!.kg - w[0]!.kg : null,
    streaks: raw.streaks,
    observations: obs,
    goalsAchieved: raw.goals_achieved, tasksOpen: raw.tasks_open, tasksOverdue: raw.tasks_overdue,
  };
}
export type AnalyticsModel = ReturnType<typeof analyticsModel>;

/** Écart avec la période précédente, prêt à afficher ; null si l'une des deux manque. */
export function delta(cur: number | null, prev: number | null | undefined) {
  if (cur === null || prev === null || prev === undefined) return null;
  return cur - prev;
}
