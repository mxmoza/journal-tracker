import Link from 'next/link';
import { financeModel, type FinanceSummaryRaw, type MonthPoint } from '@lifeos/core';
import { FinanceNav, MonthsChart } from '@/components/Finance';
import { money, pct } from '@/lib/format';
import { financeContext, monthLabel, monthParam, shiftMonth } from '@/lib/finance';

export const dynamic = 'force-dynamic';

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ month?: string; range?: string }> }) {
  const sp = await searchParams;
  const { supabase, today } = await financeContext();
  const month = monthParam(sp.month, today);
  const range = sp.range === '12' ? 12 : sp.range === '24' ? 24 : 6;
  const [mo, s] = await Promise.all([
    supabase.rpc('finance_months', { p_today: today, p_months: range }),
    supabase.rpc('finance_summary', { p_today: today, p_month: `${month}-01` }),
  ]);
  if (mo.error || s.error) return <p className="notice err" role="alert">Impossible de charger les rapports : {(mo.error ?? s.error)!.message}.</p>;
  const points = ((mo.data ?? []) as MonthPoint[]).map((p) => ({ ...p, income_cents: Number(p.income_cents), expense_cents: Number(p.expense_cents) }));
  const m = financeModel(s.data as FinanceSummaryRaw);
  const withData = points.filter((p) => p.has_data);
  const avgExp = withData.length ? Math.round(withData.reduce((n, p) => n + p.expense_cents, 0) / withData.length) : null;
  return (
    <>
      <div className="page-head"><h1>Rapports</h1><FinanceNav current="reports" /></div>
      <div className="grid">
        <section className="card span-12" aria-labelledby="r-months">
          <div className="card-head"><h2 id="r-months">Entrées et sorties</h2>
            <div className="head-links">{[6, 12, 24].map((r) => <Link key={r} href={`/finance/reports?range=${r}&month=${month}`} aria-current={r === range ? 'page' : undefined}>{r} mois</Link>)}</div></div>
          {avgExp !== null && <p className="sub" style={{ margin: 0 }}>Dépense moyenne sur les {withData.length} mois avec données : {money(avgExp)}</p>}
          <MonthsChart points={points} />
        </section>
        <section className="card span-12" aria-labelledby="r-cat">
          <div className="card-head"><h2 id="r-cat" style={{ textTransform: 'capitalize' }}>Dépenses par catégorie · {monthLabel(month)}</h2>
            <div className="day-nav" style={{ marginTop: 0 }}>
              <Link href={`/finance/reports?range=${range}&month=${shiftMonth(month, -1)}`} aria-label="Mois précédent">‹</Link>
              {month < today.slice(0, 7) && <Link href={`/finance/reports?range=${range}&month=${shiftMonth(month, 1)}`} aria-label="Mois suivant">›</Link>}
            </div></div>
          {m.byCategory.length === 0 ? <p className="empty">Aucune dépense ce mois-là.</p> : (
            <ul className="rows">{m.byCategory.map((c) => (
              <li key={c.category_id ?? 'none'} style={{ display: 'grid', gap: 6 }}>
                <span className="card-head"><span>{c.name}</span><span className="num">{money(c.cents)} · {pct(c.share)}</span></span>
                <span className="bar" aria-hidden="true"><span style={{ width: `${Math.round(c.share * 100)}%` }} /></span>
              </li>
            ))}</ul>
          )}
        </section>
      </div>
    </>
  );
}
