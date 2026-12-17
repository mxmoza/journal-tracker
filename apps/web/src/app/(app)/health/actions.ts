'use server';
import { expandSets, nutritionInput, targetsInput, weighInInput, workoutInput } from '@lifeos/core';
import { backTo, firstIssue, str } from '@/lib/actions';
import { financeContext as ctx } from '@/lib/finance';

const fail = (f: FormData, m: string) => backTo(f, '/health', 'error', m);
const ok = (f: FormData, m: string) => backTo(f, '/health', 'saved', m);

export async function saveWeighIn(f: FormData) {
  const p = weighInInput.safeParse({ date: str(f, 'date'), weight_kg: str(f, 'weight_kg'), body_fat_pct: str(f, 'body_fat_pct') });
  if (!p.success) return fail(f, firstIssue(p.error, 'Pesée invalide'));
  const { supabase, uid, today } = await ctx();
  if (p.data.date > today) return fail(f, 'La date ne peut pas être dans le futur.');
  const { error } = await supabase.from('weigh_ins').upsert({ ...p.data, user_id: uid }, { onConflict: 'user_id,date' });
  if (error) return fail(f, 'Enregistrement impossible : ' + error.message);
  await ok(f, 'Pesée enregistrée.');
}
export async function deleteWeighIn(f: FormData) {
  const { supabase } = await ctx();
  const { error } = await supabase.from('weigh_ins').delete().eq('id', str(f, 'id'));
  if (error) return fail(f, error.message);
  await ok(f, 'Pesée supprimée.');
}

export async function saveWorkout(f: FormData) {
  let sets;
  try {
    const rows = JSON.parse(str(f, 'sets') || '[]') as { exercise: string; sets: string; reps: string; weight_kg: string }[];
    sets = expandSets(Array.isArray(rows) ? rows.slice(0, 50) : []);
  } catch (e) { return fail(f, e instanceof Error && !(e instanceof SyntaxError) ? e.message : 'Séries illisibles'); }
  const p = workoutInput.safeParse({
    date: str(f, 'date'), kind: str(f, 'kind'), duration_min: str(f, 'duration_min'), distance_km: str(f, 'distance_km'),
    calories: str(f, 'calories'), note: str(f, 'note'), sets,
  });
  if (!p.success) return fail(f, firstIssue(p.error, 'Séance invalide'));
  const { supabase, today } = await ctx();
  if (p.data.date > today) return fail(f, 'La date ne peut pas être dans le futur.');
  const id = str(f, 'id');
  const { error } = await supabase.rpc('save_workout', {
    p_id: id || null, p_date: p.data.date, p_kind: p.data.kind, p_duration: p.data.duration_min, p_distance: p.data.distance_km,
    p_calories: p.data.calories, p_note: p.data.note, p_sets: p.data.sets,
  });
  if (error) return fail(f, 'Enregistrement impossible : ' + error.message);
  f.set('back', '/health');
  await ok(f, id ? 'Séance modifiée.' : 'Séance enregistrée.');
}
export async function deleteWorkout(f: FormData) {
  const { supabase } = await ctx();
  const { error } = await supabase.rpc('delete_workout', { p_id: str(f, 'id') });
  if (error) return fail(f, error.message);
  await ok(f, 'Séance supprimée.');
}

export async function saveNutrition(f: FormData) {
  const p = nutritionInput.safeParse({ date: str(f, 'date'), calories: str(f, 'calories'), protein_g: str(f, 'protein_g') });
  if (!p.success) return fail(f, firstIssue(p.error, 'Saisie invalide'));
  const { supabase, uid, today } = await ctx();
  if (p.data.date > today) return fail(f, 'La date ne peut pas être dans le futur.');
  const { error } = await supabase.from('nutrition_days').upsert({ ...p.data, user_id: uid }, { onConflict: 'user_id,date' });
  if (error) return fail(f, 'Enregistrement impossible : ' + error.message);
  await ok(f, 'Nutrition enregistrée.');
}

export async function saveTargets(f: FormData) {
  const p = targetsInput.safeParse({
    calories_target: str(f, 'calories_target'), protein_target_g: str(f, 'protein_target_g'),
    water_target_ml: str(f, 'water_target_ml'), height_cm: str(f, 'height_cm'),
  });
  if (!p.success) return fail(f, firstIssue(p.error, 'Cibles invalides'));
  const { supabase, uid } = await ctx();
  const { error } = await supabase.from('profiles').update(p.data).eq('id', uid);
  if (error) return fail(f, 'Enregistrement impossible : ' + error.message);
  await ok(f, 'Cibles enregistrées.');
}
