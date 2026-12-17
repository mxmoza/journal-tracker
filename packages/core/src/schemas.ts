import { z } from 'zod';
import { isISODate } from './dates';

/** Validation partagée web, mobile et Edge Functions. Reprend les contraintes SQL. */
export const isoDate = z.string().refine(isISODate, 'Date invalide (AAAA-MM-JJ)');
export const amount = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, 'Montant invalide').refine((s) => Number(s) > 0, 'Le montant doit être positif');

export const transactionInput = z
  .object({
    account_id: z.uuid(),
    to_account_id: z.uuid().nullish(),
    category_id: z.uuid().nullish(),
    type: z.enum(['income', 'expense', 'transfer']),
    amount,
    date: isoDate,
    description: z.string().max(300).nullish(),
  })
  .refine((t) => (t.type === 'transfer') === !!t.to_account_id, { message: 'Un transfert demande un compte de destination' })
  .refine((t) => t.to_account_id !== t.account_id, { message: 'Les deux comptes doivent être différents' });

export const scale = z.number().int().min(1).max(5);

export const morningCheckinInput = z.object({
  date: isoDate,
  mood: scale.nullish(),
  sleep_quality: scale.nullish(),
  sleep_hours: z.number().min(0).max(24).nullish(),
  answers: z.record(z.string(), z.unknown()).default({}),
});

export const eveningCheckinInput = z.object({
  date: isoDate,
  fajr: z.boolean().nullish(),
  dhuhr: z.boolean().nullish(),
  asr: z.boolean().nullish(),
  maghrib: z.boolean().nullish(),
  isha: z.boolean().nullish(),
  quran_minutes: z.number().int().min(0).nullish(),
  workout_done: z.boolean().nullish(),
  cardio_minutes: z.number().int().min(0).nullish(),
  water_ml: z.number().int().min(0).nullish(),
  note: z.string().max(4000).nullish(),
  answers: z.record(z.string(), z.unknown()).default({}),
});

export type TransactionInput = z.infer<typeof transactionInput>;

const quarterTime = z.string().regex(/^([01]\d|2[0-3]):(00|15|30|45)$/, 'Choisis une heure au quart d’heure');

/** Paramètres : mêmes règles que les contraintes SQL (fuseau valide, heures au quart d'heure). */
export const settingsInput = z.object({
  display_name: z.string().trim().max(80).transform((s) => (s === '' ? null : s)),
  timezone: z.string().refine((tz) => {
    try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
  }, 'Fuseau horaire inconnu'),
  theme: z.enum(['system', 'light', 'dark']),
  height_cm: z.union([z.literal('').transform(() => null), z.coerce.number().min(50).max(260)]),
  morning_time: quarterTime,
  evening_time: quarterTime,
  morning_enabled: z.boolean(),
  evening_enabled: z.boolean(),
  task_reminders: z.boolean(),
  weekly_report: z.boolean(),
  monthly_report: z.boolean(),
  bill_reminders: z.boolean(),
  budget_alerts: z.boolean(),
  goal_reminders: z.boolean(),
  email_enabled: z.boolean(),
  push_enabled: z.boolean(),
});
export type SettingsInput = z.infer<typeof settingsInput>;
