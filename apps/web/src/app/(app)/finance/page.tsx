import { financeModel, type FinanceSummaryRaw } from '@lifeos/core';
import { FinanceNav, FinanceOverview, Notices } from '@/components/Finance';
import { TxForm, type Cat } from '@/components/TxForm';
import { financeContext, monthLabel } from '@/lib/finance';
import { addAccount, addTransaction, setAccountArchived } from './actions';
import { readFlash } from '@/lib/flash';

export const dynamic = 'force-dynamic';

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ n?: string }> }) {
  const { saved, error } = await readFlash((await searchParams).n);
  const { supabase, today } = await financeContext();
  // Les récurrences échues s'inscrivent avant la lecture (idempotent).
  const rec = await supabase.rpc('apply_recurring', { p_today: today });
  const month = today.slice(0, 7);
  const [s, c] = await Promise.all([
    supabase.rpc('finance_summary', { p_today: today, p_month: `${month}-01` }),
    supabase.from('categories').select('id, name, kind').order('name'),
  ]);
  if (s.error || c.error) return <p className="notice err" role="alert">Impossible de charger tes finances : {(s.error ?? c.error)!.message}.</p>;
  const m = financeModel(s.data as FinanceSummaryRaw);
  const created = rec.data ? Number(rec.data) : 0;
  return (
    <>
      <div className="page-head"><h1>Finances</h1><FinanceNav current="home" /></div>
      <Notices saved={saved ?? (created ? `${created} transaction${created > 1 ? 's' : ''} récurrente${created > 1 ? 's' : ''} ajoutée${created > 1 ? 's' : ''}.` : undefined)} error={error ?? rec.error?.message} />
      <FinanceOverview m={m} monthName={monthLabel(month)} actions={{ addAccount, setAccountArchived }}
        extra={<TxForm accounts={m.accounts} categories={(c.data ?? []) as Cat[]} today={today} action={addTransaction} back="/finance" />} />
    </>
  );
}
