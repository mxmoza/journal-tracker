import { z } from 'zod';
import { type ISODate, addDays, isISODate } from './dates';
import { PRAYERS, prayersDone } from './daily';
import { type Answer, type ShowIf, isVisible } from './questions';

/** Suivi quotidien : formes partagées par le web, le mobile et la base. */
export type Slot = 'morning' | 'evening';
export type AnswerType = 'boolean' | 'number' | 'text' | 'scale' | 'choice';

export interface DailyQuestion {
  key: string;
  slot: Slot;
  label: string;
  answer_type: AnswerType;
  options?: string[] | null;
  show_if?: ShowIf | null;
}

export interface Habit {
  id: string;
  name: string;
  kind: 'boolean' | 'count' | 'duration';
  target: number | null;
  slot: Slot;
  active: boolean;
}

export interface CheckinRow {
  id: string;
  date: ISODate;
  kind: Slot;
  mood: number | null;
  sleep_quality: number | null;
  sleep_hours: number | null;
  fajr: boolean | null; dhuhr: boolean | null; asr: boolean | null; maghrib: boolean | null; isha: boolean | null;
  quran_minutes: number | null;
  workout_done: boolean | null;
  cardio_minutes: number | null;
  water_ml: number | null;
  answers: Record<string, Answer>;
  note: string | null;
  updated_at?: string;
}

/** Réponse de la fonction SQL daily_day. */
export interface DayRaw {
  date: ISODate;
  morning: CheckinRow | null;
  evening: CheckinRow | null;
  habit_values: Record<string, number>;
  habits: Habit[];
  questions: DailyQuestion[];
}

// ---------------------------------------------------------------------------
// Réponses aux questions
// ---------------------------------------------------------------------------

function coerce(q: DailyQuestion, v: unknown): Answer {
  if (v === undefined || v === null || v === '') return undefined;
  switch (q.answer_type) {
    case 'boolean':
      if (typeof v === 'boolean') return v;
      if (v === 'true' || v === 'oui') return true;
      if (v === 'false' || v === 'non') return false;
      return undefined;
    case 'number': {
      const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
      return Number.isFinite(n) && n >= 0 ? n : undefined;
    }
    case 'scale': {
      const n = typeof v === 'number' ? v : Number(v);
      return Number.isInteger(n) && n >= 1 && n <= 5 ? n : undefined;
    }
    case 'choice':
      return typeof v === 'string' && (q.options ?? []).includes(v) ? v : undefined;
    case 'text': {
      const s = String(v).trim().slice(0, 2000);
      return s === '' ? undefined : s;
    }
  }
}

/**
 * Garde seulement les réponses aux questions du créneau qui sont visibles avec
 * les réponses données, converties au bon type. Une question masquée (sa
 * condition n'est plus remplie) perd sa réponse, ce qui peut en masquer
 * d'autres : on recommence jusqu'à ce que rien ne change.
 */
export function sanitizeAnswers(questions: DailyQuestion[], slot: Slot, raw: Record<string, unknown>): Record<string, Answer> {
  const qs = questions.filter((q) => q.slot === slot);
  let out: Record<string, Answer> = {};
  for (const q of qs) {
    const v = coerce(q, raw[q.key]);
    if (v !== undefined) out[q.key] = v;
  }
  for (let i = 0; i <= qs.length; i++) {
    const next: Record<string, Answer> = {};
    for (const q of qs) if (out[q.key] !== undefined && isVisible(q.show_if, out)) next[q.key] = out[q.key];
    if (Object.keys(next).length === Object.keys(out).length) return next;
    out = next;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Champs fixes du bilan
// ---------------------------------------------------------------------------

const optScale = z.number().int().min(1).max(5).nullish();
const optMinutes = z.number().int().min(0).max(1440).nullish();
const optBool = z.boolean().nullish();

export const morningFields = z.object({
  mood: optScale,
  sleep_quality: optScale,
  sleep_hours: z.number().min(0).max(24).nullish(),
  note: z.string().max(4000).nullish(),
}).strict();

export const eveningFields = z.object({
  mood: optScale,
  fajr: optBool, dhuhr: optBool, asr: optBool, maghrib: optBool, isha: optBool,
  quran_minutes: optMinutes,
  workout_done: optBool,
  cardio_minutes: optMinutes,
  water_ml: z.number().int().min(0).max(20000).nullish(),
  note: z.string().max(4000).nullish(),
}).strict();

export type MorningFields = z.infer<typeof morningFields>;
export type EveningFields = z.infer<typeof eveningFields>;

/** Retire les champs vides pour n'envoyer que ce qui a été saisi. */
function compact<T extends Record<string, unknown>>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '')) as Partial<T>;
}

const habitValues = z.record(z.uuid(), z.number().min(0).max(100000));

/** Données prêtes pour la fonction SQL save_checkin. */
export interface CheckinPayload {
  p_kind: Slot;
  p_date: ISODate;
  p_fields: Record<string, unknown>;
  p_answers: Record<string, Answer>;
  p_habits: Record<string, number>;
}

export type ParseResult = { ok: true; payload: CheckinPayload } | { ok: false; error: string };

/**
 * Valide un bilan avant envoi. Les mêmes règles sont revérifiées en base.
 * `today` est la date du jour dans le fuseau de l'utilisateur.
 */
export function parseCheckin(
  input: { kind: Slot; date: string; fields: Record<string, unknown>; answers: Record<string, unknown>; habits: Record<string, unknown> },
  ctx: { today: ISODate; questions: DailyQuestion[]; habits: Habit[] },
): ParseResult {
  if (!isISODate(input.date)) return { ok: false, error: 'Date invalide.' };
  if (input.date > ctx.today) return { ok: false, error: 'On ne peut pas remplir un bilan pour un jour à venir.' };
  const schema = input.kind === 'morning' ? morningFields : eveningFields;
  const f = schema.safeParse(input.fields);
  if (!f.success) return { ok: false, error: f.error.issues[0]?.message ?? 'Valeur invalide.' };

  const allowed = new Set(ctx.habits.filter((h) => h.active && h.slot === input.kind).map((h) => h.id));
  const habits: Record<string, number> = {};
  const hv = habitValues.safeParse(input.habits);
  if (!hv.success) return { ok: false, error: 'Valeur d’habitude invalide.' };
  for (const [id, v] of Object.entries(hv.data)) if (allowed.has(id) && v > 0) habits[id] = v;

  const fields = compact(f.data);
  if (typeof fields.note === 'string') {
    const t = fields.note.trim();
    if (t) fields.note = t; else delete fields.note;
  }
  return {
    ok: true,
    payload: {
      p_kind: input.kind,
      p_date: input.date,
      p_fields: fields,
      p_answers: sanitizeAnswers(ctx.questions, input.kind, input.answers),
      p_habits: habits,
    },
  };
}

// ---------------------------------------------------------------------------
// Personnalisation : habitudes et questions
// ---------------------------------------------------------------------------

const optTarget = z.union([z.literal('').transform(() => null), z.null(), z.coerce.number().positive().max(100000)]);

export const habitInput = z.object({
  name: z.string().trim().min(1, 'Donne un nom à l’habitude').max(80),
  kind: z.enum(['boolean', 'count', 'duration']),
  target: optTarget,
  slot: z.enum(['morning', 'evening']),
}).transform((h) => ({ ...h, target: h.kind === 'boolean' ? null : h.target }));
export type HabitInput = z.infer<typeof habitInput>;

/** Clé technique stable tirée du libellé : « Énergie du soir » → energie_du_soir. */
export function questionKey(label: string, taken: Iterable<string>): string {
  const base = label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 34) || 'question';
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let i = 2; ; i++) if (!used.has(`${base}_${i}`)) return `${base}_${i}`;
}

export const questionInput = z.object({
  label: z.string().trim().min(1, 'Écris la question').max(200),
  slot: z.enum(['morning', 'evening']),
  answer_type: z.enum(['boolean', 'number', 'text', 'scale', 'choice']),
  options: z.string().default(''),
  depends_on: z.string().default(''),
}).transform((q, ctx) => {
  let options: string[] | null = null;
  if (q.answer_type === 'choice') {
    options = [...new Set(q.options.split(',').map((s) => s.trim()).filter(Boolean))];
    if (options.length < 2 || options.length > 12) {
      ctx.addIssue({ code: 'custom', message: 'Une question à choix demande entre 2 et 12 réponses, séparées par des virgules' });
      return z.NEVER;
    }
  }
  const show_if: ShowIf | null = q.depends_on ? { question: q.depends_on, equals: true } : null;
  return { label: q.label, slot: q.slot, answer_type: q.answer_type, options, show_if };
});
export type QuestionInput = z.infer<typeof questionInput>;

// ---------------------------------------------------------------------------
// Vue d'une journée
// ---------------------------------------------------------------------------

export interface DayModel {
  date: ISODate;
  isToday: boolean;
  prev: ISODate;
  next: ISODate | null;
  morning: CheckinRow | null;
  evening: CheckinRow | null;
  prayersDone: number | null;
  habits: Record<Slot, (Habit & { value: number })[]>;
  questions: Record<Slot, DailyQuestion[]>;
}

export function dayModel(raw: DayRaw, today: ISODate): DayModel {
  const bySlot = <T extends { slot: Slot }>(xs: T[]) => ({
    morning: xs.filter((x) => x.slot === 'morning'),
    evening: xs.filter((x) => x.slot === 'evening'),
  });
  return {
    date: raw.date,
    isToday: raw.date === today,
    prev: addDays(raw.date, -1),
    next: raw.date < today ? addDays(raw.date, 1) : null,
    morning: raw.morning,
    evening: raw.evening,
    prayersDone: raw.evening ? prayersDone(raw.evening) : null,
    habits: bySlot(raw.habits.map((h) => ({ ...h, target: h.target === null ? null : Number(h.target), value: Number(raw.habit_values[h.id] ?? 0) }))),
    questions: bySlot(raw.questions),
  };
}

// ---------------------------------------------------------------------------
// Historique mensuel
// ---------------------------------------------------------------------------

/** Une ligne de la fonction SQL daily_history. */
export interface HistoryRow {
  date: ISODate;
  morning: boolean;
  evening: boolean;
  prayers: number | null;
  workout: boolean;
  mood: number | null;
  habits_done: number;
}

export interface MonthCell { date: ISODate; inMonth: boolean; future: boolean; entry: HistoryRow | null }

export interface MonthModel {
  month: string;
  prev: string;
  next: string | null;
  weeks: MonthCell[][];
  /** Calculés seulement sur les jours saisis du mois. */
  summary: { daysLogged: number; eveningDays: number; prayerRate: number | null; workoutDays: number };
}

const shiftMonth = (m: string, d: number) => {
  const [y, mo] = m.split('-').map(Number) as [number, number];
  const t = new Date(Date.UTC(y, mo - 1 + d, 1));
  return t.toISOString().slice(0, 7);
};

export function monthRange(month: string): { from: ISODate; to: ISODate } {
  const from = `${month}-01`;
  return { from, to: addDays(`${shiftMonth(month, 1)}-01`, -1) };
}

/** Grille du mois, semaines complètes ; weekStart 1 = lundi, 0 = dimanche. */
export function monthModel(month: string, rows: HistoryRow[], today: ISODate, weekStart: 0 | 1 = 1): MonthModel {
  const { from, to } = monthRange(month);
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const dow = new Date(`${from}T00:00:00Z`).getUTCDay();
  let day = addDays(from, -((dow - weekStart + 7) % 7));
  const weeks: MonthCell[][] = [];
  while (day <= to) {
    const week: MonthCell[] = [];
    for (let i = 0; i < 7; i++) {
      const inMonth = day >= from && day <= to;
      week.push({ date: day, inMonth, future: day > today, entry: inMonth ? byDate.get(day) ?? null : null });
      day = addDays(day, 1);
    }
    weeks.push(week);
  }
  const inMonth = rows.filter((r) => r.date >= from && r.date <= to);
  const evenings = inMonth.filter((r) => r.evening);
  const prayers = evenings.reduce((n, r) => n + (r.prayers ?? 0), 0);
  return {
    month,
    prev: shiftMonth(month, -1),
    next: shiftMonth(month, 1) <= today.slice(0, 7) ? shiftMonth(month, 1) : null,
    weeks,
    summary: {
      daysLogged: inMonth.length,
      eveningDays: evenings.length,
      prayerRate: evenings.length ? prayers / (evenings.length * PRAYERS.length) : null,
      workoutDays: inMonth.filter((r) => r.workout).length,
    },
  };
}
