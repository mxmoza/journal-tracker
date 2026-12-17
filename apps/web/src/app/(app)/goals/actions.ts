'use server';
import { goalInput, normalizeAmount } from '@lifeos/core';
import { backTo, firstIssue, str } from '@/lib/actions';
import { financeContext as ctx } from '@/lib/finance';

const fail = (f: FormData, m: string) => backTo(f, '/goals', 'error', m);
const ok = (f: FormData, m: string) => backTo(f, '/goals', 'saved', m);

export async function addGoal(f: FormData) {
  const p = goalInput.safeParse({
    title: str(f, 'title'), horizon: str(f, 'horizon') || 'short', area: str(f, 'area'), metric: str(f, 'metric'),
    start_value: str(f, 'start_value'), target_value: str(f, 'target_value'), deadline: str(f, 'deadline'),
  });
  if (!p.success) return fail(f, firstIssue(p.error, 'Objectif invalide'));
  const { supabase, uid } = await ctx();
  const { error } = await supabase.from('goals').insert({ ...p.data, user_id: uid });
  if (error) return fail(f, 'Enregistrement impossible : ' + error.message);
  await ok(f, 'Objectif ajouté.');
}
export async function addUpdate(f: FormData) {
  const raw = str(f, 'value').trim();
  const value = Number(normalizeAmount(raw));
  if (!raw || !Number.isFinite(value)) return fail(f, 'Valeur invalide');
  const note = str(f, 'note').trim().slice(0, 500) || null;
  const { supabase } = await ctx();
  const { data, error } = await supabase.rpc('add_goal_update', { p_goal: str(f, 'id'), p_value: value, p_note: note });
  if (error) return fail(f, error.message);
  await ok(f, (data as { reached?: boolean } | null)?.reached ? 'Bravo, objectif atteint !' : 'Avancement noté.');
}
export async function setGoalStatus(f: FormData) {
  const status = str(f, 'status');
  if (!['active', 'achieved', 'dropped'].includes(status)) return fail(f, 'Statut inconnu');
  const { supabase } = await ctx();
  const { error } = await supabase.from('goals')
    .update({ status, achieved_at: status === 'achieved' ? new Date().toISOString() : null }).eq('id', str(f, 'id'));
  if (error) return fail(f, error.message);
  await ok(f, status === 'active' ? 'Objectif réactivé.' : status === 'achieved' ? 'Objectif marqué atteint.' : 'Objectif abandonné.');
}
export async function deleteGoal(f: FormData) {
  const { supabase } = await ctx();
  const { error } = await supabase.from('goals').delete().eq('id', str(f, 'id'));
  if (error) return fail(f, error.message);
  await ok(f, 'Objectif supprimé.');
}
