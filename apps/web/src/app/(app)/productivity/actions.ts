'use server';
import { projectInput, taskInput } from '@lifeos/core';
import { backTo, firstIssue, str } from '@/lib/actions';
import { financeContext as ctx } from '@/lib/finance';

const fail = (f: FormData, m: string) => backTo(f, '/productivity', 'error', m);
const ok = (f: FormData, m: string) => backTo(f, '/productivity', 'saved', m);

export async function saveTask(f: FormData) {
  const p = taskInput.safeParse({
    title: str(f, 'title'), priority: str(f, 'priority') || '2', due_date: str(f, 'due_date'), recurrence: str(f, 'recurrence'),
    project_id: str(f, 'project_id'), goal_id: str(f, 'goal_id'), notes: str(f, 'notes'),
  });
  if (!p.success) return fail(f, firstIssue(p.error, 'Tâche invalide'));
  const { supabase, uid } = await ctx();
  const id = str(f, 'id');
  const { error } = id
    ? await supabase.from('tasks').update(p.data).eq('id', id)
    : await supabase.from('tasks').insert({ ...p.data, user_id: uid });
  if (error) return fail(f, 'Enregistrement impossible : ' + error.message);
  if (id) f.set('back', str(f, 'back').replace(/([?&])edit=[^&]*/, '$1'));
  await ok(f, id ? 'Tâche modifiée.' : 'Tâche ajoutée.');
}
export async function toggleTask(f: FormData) {
  const { supabase, today } = await ctx();
  const done = str(f, 'done') === '1';
  const { data, error } = done
    ? await supabase.rpc('reopen_task', { p_id: str(f, 'id') })
    : await supabase.rpc('complete_task', { p_id: str(f, 'id'), p_today: today });
  if (error) return fail(f, error.message);
  await ok(f, done ? 'Tâche rouverte.' : data ? 'Tâche faite. La prochaine est prévue.' : 'Tâche faite.');
}
export async function deleteTask(f: FormData) {
  const { supabase } = await ctx();
  const { error } = await supabase.from('tasks').delete().eq('id', str(f, 'id'));
  if (error) return fail(f, error.message);
  await ok(f, 'Tâche supprimée.');
}
export async function saveProject(f: FormData) {
  const p = projectInput.safeParse({ name: str(f, 'name'), deadline: str(f, 'deadline') });
  if (!p.success) return fail(f, firstIssue(p.error, 'Projet invalide'));
  const { supabase, uid } = await ctx();
  const { error } = await supabase.from('projects').insert({ ...p.data, user_id: uid });
  if (error) return fail(f, 'Enregistrement impossible : ' + error.message);
  await ok(f, 'Projet créé.');
}
export async function setProjectStatus(f: FormData) {
  const status = str(f, 'status');
  if (!['active', 'paused', 'done', 'archived'].includes(status)) return fail(f, 'Statut inconnu');
  const { supabase } = await ctx();
  const { error } = await supabase.from('projects').update({ status }).eq('id', str(f, 'id'));
  if (error) return fail(f, error.message);
  await ok(f, 'Projet mis à jour.');
}
export async function deleteProject(f: FormData) {
  const { supabase } = await ctx();
  const { error } = await supabase.from('projects').delete().eq('id', str(f, 'id'));
  if (error) return fail(f, error.message);
  f.set('back', '/productivity');
  await ok(f, 'Projet supprimé. Ses tâches sont gardées sans projet.');
}
