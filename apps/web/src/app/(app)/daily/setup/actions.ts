'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { habitInput, questionInput, questionKey } from '@lifeos/core';
import { createClient } from '@/lib/supabase/server';
import { flashUrl } from '@/lib/flash';

const fail = async (msg: string): Promise<never> => redirect(await flashUrl('/daily/setup', 'error', msg));

async function session() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) redirect('/login');
  return { supabase, uid };
}
const done = async (msg: string): Promise<never> => {
  revalidatePath('/daily');
  redirect(await flashUrl('/daily/setup', 'saved', msg));
};

export async function addHabit(form: FormData) {
  const p = habitInput.safeParse({
    name: String(form.get('name') ?? ''), kind: String(form.get('kind') ?? 'boolean'),
    target: String(form.get('target') ?? ''), slot: String(form.get('slot') ?? 'evening'),
  });
  if (!p.success) return fail(p.error.issues[0]?.message ?? 'Habitude invalide');
  const { supabase, uid } = await session();
  const { count } = await supabase.from('habits').select('id', { count: 'exact', head: true }).eq('slot', p.data.slot);
  const { error } = await supabase.from('habits').insert({ ...p.data, user_id: uid, sort_order: (count ?? 0) * 10 });
  if (error) return fail('Ajout impossible : ' + error.message);
  await done('Habitude ajoutée.');
}

export async function setHabitActive(form: FormData) {
  const { supabase } = await session();
  const active = form.get('active') === 'true';
  const { error } = await supabase.from('habits').update({ active }).eq('id', String(form.get('id')));
  if (error) return fail('Modification impossible : ' + error.message);
  await done(active ? 'Habitude réactivée.' : 'Habitude archivée. Son historique est gardé.');
}

export async function addQuestion(form: FormData) {
  const p = questionInput.safeParse({
    label: String(form.get('label') ?? ''), slot: String(form.get('slot') ?? 'evening'),
    answer_type: String(form.get('answer_type') ?? 'text'), options: String(form.get('options') ?? ''),
    depends_on: String(form.get('depends_on') ?? ''),
  });
  if (!p.success) return fail(p.error.issues[0]?.message ?? 'Question invalide');
  const { supabase, uid } = await session();
  const { data: existing, error: e1 } = await supabase.from('questions').select('key, slot, answer_type, sort_order');
  if (e1) return fail(e1.message);
  const same = (existing ?? []).filter((q) => q.slot === p.data.slot);
  const dep = p.data.show_if && 'question' in p.data.show_if ? p.data.show_if.question : null;
  if (dep && !same.some((q) => q.key === dep && q.answer_type === 'boolean')) {
    return fail('La condition doit porter sur une question oui/non du même bilan');
  }
  const { error } = await supabase.from('questions').insert({
    ...p.data, user_id: uid, key: questionKey(p.data.label, same.map((q) => q.key)),
    sort_order: Math.max(0, ...same.map((q) => q.sort_order)) + 10,
  });
  if (error) return fail('Ajout impossible : ' + error.message);
  await done('Question ajoutée.');
}

export async function setQuestionActive(form: FormData) {
  const { supabase } = await session();
  const active = form.get('active') === 'true';
  const { error } = await supabase.from('questions').update({ active })
    .eq('slot', String(form.get('slot'))).eq('key', String(form.get('key')));
  if (error) return fail('Modification impossible : ' + error.message);
  await done(active ? 'Question réactivée.' : 'Question masquée. Les réponses passées sont gardées.');
}

export async function restoreDefaults() {
  const { supabase } = await session();
  const { error } = await supabase.rpc('restore_default_questions');
  if (error) return fail('Impossible : ' + error.message);
  await done('Questions par défaut remises.');
}
