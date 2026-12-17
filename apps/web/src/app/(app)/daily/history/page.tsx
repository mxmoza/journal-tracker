import Link from 'next/link';
import { monthModel, monthRange, type HistoryRow } from '@lifeos/core';
import { HistoryMonth } from '@/components/HistoryMonth';
import { dailyContext } from '@/lib/daily';

export const dynamic = 'force-dynamic';

export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { month: asked } = await searchParams;
  const { supabase, today, weekStart } = await dailyContext();
  const month = asked && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked <= today.slice(0, 7) ? asked : today.slice(0, 7);
  const { from, to } = monthRange(month);
  const { data, error } = await supabase.rpc('daily_history', { p_from: from, p_to: to });
  if (error) return <div className="notice err" role="alert">Impossible de charger l’historique : {error.message}.</div>;
  return (
    <>
      <div className="page-head">
        <h1>Historique</h1>
        <div className="head-links"><Link href="/daily">Retour au suivi</Link></div>
      </div>
      <HistoryMonth m={monthModel(month, (data ?? []) as HistoryRow[], today, weekStart)} today={today} />
    </>
  );
}
