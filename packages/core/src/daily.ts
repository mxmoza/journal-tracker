import { type ISODate, addDays, lastNDays } from './dates';

export const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
export type Prayer = (typeof PRAYERS)[number];

export interface EveningCheckin {
  date: ISODate;
  fajr?: boolean | null;
  dhuhr?: boolean | null;
  asr?: boolean | null;
  maghrib?: boolean | null;
  isha?: boolean | null;
  workout_done?: boolean | null;
}

export function prayersDone(c: EveningCheckin): number {
  return PRAYERS.reduce((n, p) => n + (c[p] === true ? 1 : 0), 0);
}

/**
 * Taux de prière sur la fenêtre : prières faites / prières des jours où un bilan
 * du soir existe. Les jours sans bilan ne comptent pas comme manqués, ils sont
 * signalés à part (daysWithData), pour que les stats reflètent ce qui a été saisi.
 */
export function prayerRate(checkins: EveningCheckin[], end: ISODate, windowDays: number) {
  const days = new Set(lastNDays(end, windowDays));
  const inWindow = checkins.filter((c) => days.has(c.date));
  const done = inWindow.reduce((n, c) => n + prayersDone(c), 0);
  const possible = inWindow.length * PRAYERS.length;
  const perPrayer = Object.fromEntries(
    PRAYERS.map((p) => [p, inWindow.length ? inWindow.filter((c) => c[p] === true).length / inWindow.length : null]),
  ) as Record<Prayer, number | null>;
  return { rate: possible ? done / possible : null, done, possible, daysWithData: inWindow.length, perPrayer };
}

/**
 * Série en cours : nombre de jours consécutifs jusqu'à `end` qui satisfont `ok`.
 * Si `end` n'a pas encore de donnée, on part de la veille (la journée n'est pas finie).
 */
export function streak(dates: Map<ISODate, boolean>, end: ISODate): number {
  let day = dates.has(end) ? end : addDays(end, -1);
  let n = 0;
  while (dates.get(day) === true) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

export function allPrayersStreak(checkins: EveningCheckin[], end: ISODate): number {
  return streak(new Map(checkins.map((c) => [c.date, prayersDone(c) === PRAYERS.length])), end);
}

export function workoutStreak(checkins: EveningCheckin[], end: ISODate): number {
  return streak(new Map(checkins.map((c) => [c.date, c.workout_done === true])), end);
}
