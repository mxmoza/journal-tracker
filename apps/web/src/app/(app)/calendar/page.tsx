import Link from 'next/link';
import { CALENDAR_LABEL, WORKOUT_KINDS, calendarGrid, type CalendarItem } from '@lifeos/core';
import { longDate, money } from '@/lib/format';
import { financeContext, monthLabel, shiftMonth } from '@/lib/finance';

export const dynamic = 'force-dynamic';
const HREF: Partial<Record<CalendarItem['kind'], string>> = {
  task: '/productivity', task_done: '/productivity', project: '/productivity', checkin: '/daily', workout: '/health', weigh_in: '/health',
  transaction: '/finance/transactions', recurring: '/finance/plan', savings_goal: '/finance/plan', goal: '/goals',
};

function detail(it: CalendarItem) {
  if (it.cents !== undefined) return `${it.type === 'income' ? '+' : '−'}${money(Math.abs(it.cents))}`;
  if (it.minutes) return `${it.minutes} min`;
  return null;
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ month?: string; day?: string }> }) {
  const sp = await searchParams;
  const { supabase, today, weekStart } = await financeContext();
  const month = sp.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month) ? sp.month : today.slice(0, 7);
  const grid0 = calendarGrid(month, [], today, weekStart);
  const { data, error } = await supabase.rpc('calendar_range', { p_from: grid0.from, p_to: grid0.to, p_today: today });
  if (error) return <p className="notice err" role="alert">Impossible de charger le calendrier : {error.message}.</p>;
  const TYPE: Record<string, string> = { expense: 'Dépense', income: 'Revenu', transfer: 'Virement' };
  const items = ((data ?? []) as CalendarItem[]).map((it) => ({
    ...it,
    title: it.kind === 'workout' ? WORKOUT_KINDS[it.title as keyof typeof WORKOUT_KINDS] ?? it.title
      : (it.kind === 'transaction' || it.kind === 'recurring') && it.title === it.type ? TYPE[it.type] ?? it.title : it.title,
  }));
  const grid = calendarGrid(month, items, today, weekStart);
  const day = sp.day && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) && sp.day >= grid.from && sp.day <= grid.to ? sp.day : null;
  const dayItems = day ? items.filter((i) => i.date === day) : [];
  const heads = grid.weeks[0]!.map((c) => new Intl.DateTimeFormat('fr-CA', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${c.date}T12:00:00Z`)));
  const q = (m: string, d?: string) => `/calendar?month=${m}${d ? `&day=${d}` : ''}`;
  return (
    <>
      <div className="page-head">
        <h1 style={{ textTransform: 'capitalize' }}>{monthLabel(month)}</h1>
        <nav className="head-links" aria-label="Mois">
          <Link href={q(shiftMonth(month, -1))}>Mois précédent</Link>
          <Link href={q(today.slice(0, 7), today)} aria-current={month === today.slice(0, 7) ? 'page' : undefined}>Aujourd’hui</Link>
          <Link href={q(shiftMonth(month, 1))}>Mois suivant</Link>
        </nav>
      </div>
      <div className="grid">
        <section className="card span-8" aria-label="Grille du mois">
          {items.length === 0 && <p className="empty">Rien d’enregistré ni de prévu ce mois-ci.</p>}
          <div role="grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4 }}>
            {heads.map((h, i) => <div key={i} role="columnheader" className="faint" style={{ fontSize: 'var(--font-xs)', textAlign: 'center' }}>{h}</div>)}
            {grid.weeks.flat().map((c) => (
              <Link key={c.date} role="gridcell" href={q(month, c.date)} aria-label={`${longDate(c.date)}, ${c.items.length} élément${c.items.length > 1 ? 's' : ''}`}
                aria-current={c.isToday ? 'date' : undefined}
                className={`cal-cell${c.inMonth ? '' : ' out'}${c.date === day ? ' sel' : ''}`}>
                <span style={c.isToday ? { color: 'var(--accent)', fontWeight: 600 } : undefined}>{Number(c.date.slice(8))}</span>
                {c.items.slice(0, 3).map((it, i) => <span key={i} className={`cal-item k-${it.kind}`} style={it.done ? { textDecoration: 'line-through' } : undefined}>{it.title}</span>)}
                {c.items.length > 3 && <span className="cal-item faint">+{c.items.length - 3}</span>}
                {c.items.length > 0 && <span className="cal-count">{c.items.length}</span>}
              </Link>
            ))}
          </div>
        </section>
        <section className="card span-4" aria-labelledby="cal-day">
          <h2 id="cal-day">{day ? longDate(day) : 'Choisis un jour'}</h2>
          {!day ? <p className="empty">Touche un jour pour voir ce qui s’y trouve.</p>
            : dayItems.length === 0 ? <p className="empty">Rien ce jour-là.</p> : (
              <ul className="rows">{dayItems.map((it, i) => (
                <li key={i}><span><span className={`cal-item k-${it.kind}`} style={{ whiteSpace: 'normal' }}>{CALENDAR_LABEL[it.kind]}</span><br />
                  {HREF[it.kind] ? <Link href={HREF[it.kind]!}>{it.title}</Link> : it.title}</span>
                  <span className="num faint">{detail(it)}</span></li>
              ))}</ul>
            )}
          <p className="hint">Tout vient de ce que tu as enregistré. Les dépenses « Prévu » viennent de tes récurrences et ne sont pas encore inscrites.</p>
        </section>
      </div>
    </>
  );
}
