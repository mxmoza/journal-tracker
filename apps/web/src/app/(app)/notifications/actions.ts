'use server';
import { z } from 'zod';
import { backTo, str } from '@/lib/actions';
import { financeContext } from '@/lib/finance';

export async function markRead(f: FormData) {
  const id = z.uuid().safeParse(str(f, 'id'));
  if (!id.success) return backTo(f, '/notifications', 'error', 'Rappel inconnu');
  const { supabase } = await financeContext();
  const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id.data);
  if (error) return backTo(f, '/notifications', 'error', 'Impossible : ' + error.message);
  await backTo(f, '/notifications', 'saved', 'Rappel marqué comme lu.');
}

export async function markAllRead(f: FormData) {
  const { supabase } = await financeContext();
  const { error } = await supabase.rpc('mark_all_notifications_read');
  if (error) return backTo(f, '/notifications', 'error', 'Impossible : ' + error.message);
  await backTo(f, '/notifications', 'saved', 'Tous les rappels sont marqués comme lus.');
}

export async function deleteRead(f: FormData) {
  const { supabase } = await financeContext();
  const { error } = await supabase.from('notifications').delete().not('read_at', 'is', null);
  if (error) return backTo(f, '/notifications', 'error', 'Impossible : ' + error.message);
  await backTo(f, '/notifications', 'saved', 'Rappels lus supprimés.');
}
