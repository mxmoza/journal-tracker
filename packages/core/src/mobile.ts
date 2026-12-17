import { z } from 'zod';
import { addDays, todayIn, type ISODate } from './dates';
import { isoDate } from './schemas';
import type { CalendarItem } from './life';
import type { WorkoutKind } from './life';

/** App mobile : onglets, liens des rappels, agenda et import santé. */

// ---------------------------------------------------------------- navigation
export const MOBILE_TABS = {
  overview: 'Aperçu', daily: 'Suivi', tasks: 'Tâches', finance: 'Finances', more: 'Plus',
  health: 'Santé', goals: 'Objectifs', agenda: 'Agenda', stats: 'Stats', reminders: 'Rappels', settings: 'Réglages',
} as const;
export type MobileTab = keyof typeof MOBILE_TABS;
/** Les 4 onglets du bas ; le reste est sous « Plus », comme sur le web. */
export const MOBILE_BAR: MobileTab[] = ['overview', 'daily', 'tasks', 'finance', 'more'];
export const MOBILE_MORE: MobileTab[] = ['health', 'goals', 'agenda', 'stats', 'reminders', 'settings'];

const LINK_TAB: Record<string, MobileTab> = {
  '': 'overview', daily: 'daily', productivity: 'tasks', finance: 'finance', health: 'health', goals: 'goals',
  calendar: 'agenda', analytics: 'stats', notifications: 'reminders', settings: 'settings',
};
/** Onglet à ouvrir quand on touche un rappel (lien interne du web, ex. « /finance »). */
export function tabForLink(link: string | null | undefined): MobileTab {
  if (!link || !link.startsWith('/') || link.startsWith('//')) return 'reminders';
  const first = link.slice(1).split(/[/?#]/)[0] ?? '';
  return LINK_TAB[first] ?? 'reminders';
}

// ---------------------------------------------------------------- agenda
/** Les n prochains jours qui ont quelque chose, dans l'ordre, à partir de la liste du calendrier. */
export function agendaDays(items: CalendarItem[], today: ISODate, n = 14) {
  const end = addDays(today, n - 1);
  const byDay = new Map<ISODate, CalendarItem[]>();
  for (const it of items) {
    if (it.date < today || it.date > end) continue;
    if (it.kind === 'checkin' || it.kind === 'weigh_in' || it.kind === 'task_done') continue; // déjà faits : pas dans l'agenda
    const list = byDay.get(it.date) ?? [];
    list.push(it);
    byDay.set(it.date, list);
  }
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, list]) => ({ date, items: list }));
}

// ---------------------------------------------------------------- santé
export const HEALTH_SOURCES = { healthkit: 'Apple Santé', health_connect: 'Health Connect' } as const;
export type HealthSource = keyof typeof HEALTH_SOURCES;

const KIND_BY_ACTIVITY: Record<string, WorkoutKind> = {};
const add = (kind: WorkoutKind, names: string) => names.split(' ').forEach((n) => (KIND_BY_ACTIVITY[n] = kind));
add('strength', 'traditionalstrengthtraining functionalstrengthtraining strengthtraining weightlifting crosstraining coretraining calisthenics');
add('cardio', 'running walking cycling biking swimming swimmingpool swimmingopenwater elliptical rowing rowingmachine stairclimbing stairs stairclimbingmachine highintensityintervaltraining hiit jumprope hiking runningtreadmill bikingstationary wheelchair');
add('mobility', 'yoga pilates flexibility cooldown mindandbody stretching taichi');
add('sport', 'soccer basketball tennis badminton volleyball americanfootball football hockey icehockey boxing martialarts climbing rockclimbing golf squash tabletennis cricket rugby baseball softball skating iceskating skiing snowboarding surfing paddling handball');

/** Type de séance LIFE OS à partir du nom d'activité d'Apple Santé ou de Health Connect. */
export function workoutKindFromActivity(name: string): WorkoutKind {
  const key = name.replace(/^HKWorkoutActivityType/, '').replace(/^EXERCISE_TYPE_/, '').replace(/[_\s-]/g, '').toLowerCase();
  return KIND_BY_ACTIVITY[key] ?? 'other';
}

/** Mesures brutes lues sur le téléphone (heures en ISO 8601). */
export type HealthSample = { kind: 'weight'; at: string; kg: number; bodyFatPct?: number | null }
  | { kind: 'workout'; id: string; start: string; end: string; activity: string; distanceKm?: number | null; calories?: number | null };

const healthWeighIn = z.object({ date: isoDate, weight_kg: z.number().min(20).max(400), body_fat_pct: z.number().min(2).max(70).nullable() });
const healthWorkout = z.object({
  external_id: z.string().min(1).max(200), date: isoDate, kind: z.enum(['strength', 'cardio', 'mobility', 'sport', 'other']),
  duration_min: z.number().int().min(0).max(1440), distance_km: z.number().min(0).max(1000).nullable(), calories: z.number().int().min(0).max(20000).nullable(),
});
export const healthImport = z.object({ weigh_ins: z.array(healthWeighIn).max(500), workouts: z.array(healthWorkout).max(500) });
export type HealthImport = z.infer<typeof healthImport>;

/**
 * Prépare l'envoi à import_health_data : date locale dans le fuseau de la personne,
 * une seule pesée par jour (la dernière), valeurs impossibles écartées et comptées.
 */
export function prepareHealthImport(samples: HealthSample[], timeZone: string) {
  const day = (iso: string) => todayIn(timeZone, new Date(iso));
  const weights = new Map<ISODate, { at: string; row: z.infer<typeof healthWeighIn> }>();
  const workouts: z.infer<typeof healthWorkout>[] = [];
  let rejected = 0;
  for (const s of samples) {
    if (s.kind === 'weight') {
      const row = { date: day(s.at), weight_kg: Math.round(s.kg * 100) / 100, body_fat_pct: s.bodyFatPct == null ? null : Math.round(s.bodyFatPct * 10) / 10 };
      if (!healthWeighIn.safeParse(row).success) { rejected++; continue; }
      const prev = weights.get(row.date);
      if (!prev || prev.at < s.at) weights.set(row.date, { at: s.at, row });
    } else {
      const minutes = Math.round((Date.parse(s.end) - Date.parse(s.start)) / 60000);
      const row = {
        external_id: s.id, date: day(s.start), kind: workoutKindFromActivity(s.activity), duration_min: minutes,
        distance_km: s.distanceKm == null ? null : Math.round(s.distanceKm * 100) / 100,
        calories: s.calories == null ? null : Math.round(s.calories),
      };
      if (!healthWorkout.safeParse(row).success) { rejected++; continue; }
      workouts.push(row);
    }
  }
  const payload: HealthImport = { weigh_ins: [...weights.values()].map((w) => w.row).sort((a, b) => a.date.localeCompare(b.date)), workouts };
  return { payload, rejected };
}
