'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { settingsInput } from '@lifeos/core';
import { createClient } from '@/lib/supabase/server';
import { THEME_COOKIE } from '@/lib/theme';
import { flashUrl } from '@/lib/flash';

export async function saveSettings(form: FormData) {
  const parsed = settingsInput.safeParse({
    display_name: String(form.get('display_name') ?? ''),
    timezone: String(form.get('timezone') ?? ''),
    theme: String(form.get('theme') ?? 'system'),
    height_cm: String(form.get('height_cm') ?? ''),
    morning_time: String(form.get('morning_time') ?? '').slice(0, 5),
    evening_time: String(form.get('evening_time') ?? '').slice(0, 5),
    morning_enabled: form.get('morning_enabled') === 'on',
    evening_enabled: form.get('evening_enabled') === 'on',
    task_reminders: form.get('task_reminders') === 'on',
    weekly_report: form.get('weekly_report') === 'on',
    monthly_report: form.get('monthly_report') === 'on',
    bill_reminders: form.get('bill_reminders') === 'on',
    budget_alerts: form.get('budget_alerts') === 'on',
    goal_reminders: form.get('goal_reminders') === 'on',
    email_enabled: form.get('email_enabled') === 'on',
    push_enabled: form.get('push_enabled') === 'on',
  });
  if (!parsed.success) redirect(await flashUrl('/settings', 'error', parsed.error.issues[0]?.message ?? 'Valeur invalide'));
  const s = parsed.data;

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const uid = claims?.claims?.sub;
  if (!uid) redirect('/login');

  // La RLS garantit qu'on ne peut modifier que ses propres lignes.
  const [p, n] = await Promise.all([
    supabase.from('profiles').update({ display_name: s.display_name, timezone: s.timezone, theme: s.theme, height_cm: s.height_cm }).eq('id', uid),
    supabase.from('notification_prefs').update({
      morning_time: s.morning_time, evening_time: s.evening_time, morning_enabled: s.morning_enabled,
      evening_enabled: s.evening_enabled, task_reminders: s.task_reminders, weekly_report: s.weekly_report, monthly_report: s.monthly_report,
      bill_reminders: s.bill_reminders, budget_alerts: s.budget_alerts, goal_reminders: s.goal_reminders,
      email_enabled: s.email_enabled, push_enabled: s.push_enabled,
    }).eq('user_id', uid),
  ]);
  const err = p.error ?? n.error;
  if (err) redirect(await flashUrl('/settings', 'error', 'Enregistrement impossible : ' + err.message));

  (await cookies()).set(THEME_COOKIE, s.theme, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', httpOnly: true, secure: process.env.NODE_ENV === 'production' });
  redirect(await flashUrl('/settings', 'saved', 'Paramètres enregistrés.'));
}

/** Suppression définitive : la base exige le mot SUPPRIMER, puis efface le compte et tout ce qui lui appartient. */
export async function deleteAccount(form: FormData) {
  const confirm = String(form.get('confirm') ?? '').trim();
  if (confirm !== 'SUPPRIMER') redirect(await flashUrl('/settings', 'error', 'Tape SUPPRIMER pour confirmer la suppression.'));
  const supabase = await createClient();
  const { error } = await supabase.rpc('delete_my_account', { p_confirm: confirm });
  if (error) redirect(await flashUrl('/settings', 'error', 'Suppression impossible pour le moment.'));
  await supabase.auth.signOut();
  redirect('/login?deleted=1');
}
