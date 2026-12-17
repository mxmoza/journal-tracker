import Link from 'next/link';
import { overviewModel, todayIn, type OverviewRaw } from '@lifeos/core';
import { OverviewView } from '@/components/OverviewView';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function Overview() {
  const supabase = await createClient();
  const { data: profile } = await supabase.from('profiles').select('display_name, timezone').single();
  const today = todayIn(profile?.timezone ?? 'America/Toronto');
  const [{ data, error }, { count: unread }] = await Promise.all([
    supabase.rpc('overview', { p_today: today }),
    supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null),
  ]);
  if (error || !data) {
    return <div className="notice err" role="alert">Impossible de charger l’aperçu : {error?.message ?? 'réponse vide'}.</div>;
  }
  return (
    <>
      {!!unread && (
        <p className="notice" role="status" style={{ marginBottom: 'var(--space-4)' }}>
          <Link href="/notifications">{unread === 1 ? '1 rappel non lu' : `${unread} rappels non lus`}</Link>
        </p>
      )}
      <OverviewView m={overviewModel(data as OverviewRaw)} name={profile?.display_name} />
    </>
  );
}
