import { overviewModel, todayIn, type OverviewRaw } from '@lifeos/core';
import { OverviewView } from '@/components/OverviewView';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function Overview() {
  const supabase = await createClient();
  const { data: profile } = await supabase.from('profiles').select('display_name, timezone').single();
  const today = todayIn(profile?.timezone ?? 'America/Toronto');
  const { data, error } = await supabase.rpc('overview', { p_today: today });
  if (error || !data) {
    return <div className="notice err" role="alert">Impossible de charger l’aperçu : {error?.message ?? 'réponse vide'}.</div>;
  }
  return <OverviewView m={overviewModel(data as OverviewRaw)} name={profile?.display_name} />;
}
