import Link from 'next/link';
import { DailySetup, type SetupHabit, type SetupQuestion } from '@/components/DailySetup';
import { createClient } from '@/lib/supabase/server';
import { addHabit, addQuestion, restoreDefaults, setHabitActive, setQuestionActive } from './actions';
import { readFlash } from '@/lib/flash';

export const dynamic = 'force-dynamic';

export default async function SetupPage({ searchParams }: { searchParams: Promise<{ n?: string }> }) {
  const { saved, error } = await readFlash((await searchParams).n);
  const supabase = await createClient();
  const [h, q] = await Promise.all([
    supabase.from('habits').select('id, name, kind, target, slot, active').order('sort_order').order('created_at'),
    supabase.from('questions').select('key, slot, label, answer_type, options, show_if, active').order('sort_order').order('key'),
  ]);
  if (h.error || q.error) return <div className="notice err" role="alert">Impossible de charger tes réglages : {(h.error ?? q.error)!.message}.</div>;
  return (
    <>
      <div className="page-head">
        <h1>Personnaliser le suivi</h1>
        <div className="head-links"><Link href="/daily">Retour au suivi</Link></div>
      </div>
      {saved && <p className="notice ok" role="status">{saved}</p>}
      {error && <p className="notice err" role="alert">{error}</p>}
      <DailySetup habits={(h.data ?? []) as SetupHabit[]} questions={(q.data ?? []) as SetupQuestion[]}
        actions={{ addHabit, setHabitActive, addQuestion, setQuestionActive, restoreDefaults }} />
    </>
  );
}
