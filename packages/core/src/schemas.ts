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
