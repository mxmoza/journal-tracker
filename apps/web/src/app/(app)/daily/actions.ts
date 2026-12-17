'use server';
import { revalidatePath } from 'next/cache';
import { parseCheckin, type DailyQuestion, type Habit } from '@lifeos/core';
import type { SaveState } from '@/components/CheckinForm';
import { dailyContext } from '@/lib/daily';

/** Enregistre un bilan : validation partagée, puis save_checkin (revérifie tout en base, sous RLS). */
export async function saveCheckin(_prev: SaveState, form: FormData): Promise<SaveState> {
  let input: unknown;
  try {
    input = JSON.parse(String(form.get('payload') ?? ''));
  } catch {
    return { ok: false, message: 'Formulaire illisible, recharge la page.' };
  }
  const i = input as { kind?: unknown; date?: unknown; fields?: unknown; answers?: unknown; habits?: unknown };
  if (i.kind !== 'morning' && i.kind !== 'evening') return { ok: false, message: 'Type de bilan inconnu.' };
  const obj = (x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {});

  const { supabase, today } = await dailyContext();
  const [{ data: questions, error: qe }, { data: habits, error: he }] = await Promise.all([
    supabase.from('questions').select('key, slot, label, answer_type, options, show_if').eq('active', true),
    supabase.from('habits').select('id, name, kind, target, slot, active'),
  ]);
  if (qe || he) return { ok: false, message: 'Impossible de charger tes questions : ' + (qe ?? he)!.message };

  const parsed = parseCheckin(
    { kind: i.kind, date: String(i.date ?? ''), fields: obj(i.fields), answers: obj(i.answers), habits: obj(i.habits) },
    { today, questions: (questions ?? []) as DailyQuestion[], habits: (habits ?? []) as Habit[] },
  );
  if (!parsed.ok) return { ok: false, message: parsed.error };

  const { error } = await supabase.rpc('save_checkin', parsed.payload);
  if (error) return { ok: false, message: 'Enregistrement impossible : ' + error.message };
  revalidatePath('/daily');
  revalidatePath('/');
  return { ok: true, message: i.kind === 'morning' ? 'Bilan du matin enregistré.' : 'Bilan du soir enregistré.' };
}
