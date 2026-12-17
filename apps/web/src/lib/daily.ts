import { todayIn } from '@lifeos/core';
import { createClient } from '@/lib/supabase/server';

/** Client, profil et date du jour dans le fuseau de l'utilisateur. */
export async function dailyContext() {
  const supabase = await createClient();
  const { data: profile } = await supabase.from('profiles').select('timezone, week_start').single();
  const today = todayIn(profile?.timezone ?? 'America/Toronto');
  return { supabase, today, weekStart: (profile?.week_start === 0 ? 0 : 1) as 0 | 1 };
}
