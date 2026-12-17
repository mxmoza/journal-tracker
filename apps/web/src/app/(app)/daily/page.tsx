import Link from 'next/link';
import { dayModel, isISODate, type DayRaw } from '@lifeos/core';
import { CheckinForm } from '@/components/CheckinForm';
import { dailyContext } from '@/lib/daily';
import { longDate } from '@/lib/format';
import { saveCheckin } from './actions';

export const dynamic = 'force-dynamic';

export default async function DailyPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date: asked } = await searchParams;
  const { supabase, today } = await dailyContext();
  const date = asked && isISODate(asked) && asked <= today ? asked : today;
  const { data, error } = await supabase.rpc('daily_day', { p_date: date });
  if (error || !data) return <div className="notice err" role="alert">Impossible de charger la journée : {error?.message ?? 'réponse vide'}.</div>;
  const m = dayModel(data as DayRaw, today);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Suivi quotidien</h1>
          <div className="day-nav">
            <Link href={`/daily?date=${m.prev}`} aria-label="Jour précédent">‹</Link>
            <span>{m.isToday ? 'Aujourd’hui, ' : ''}{longDate(m.date)}</span>
            {m.next ? <Link href={m.next === today ? '/daily' : `/daily?date=${m.next}`} aria-label="Jour suivant">›</Link> : <span className="faint" aria-hidden>›</span>}
          </div>
        </div>
        <div className="head-links">
          <Link href="/daily/history">Historique</Link>
          <Link href="/daily/setup">Personnaliser</Link>
        </div>
      </div>
      <div className="grid">
        {(['morning', 'evening'] as const).map((kind) => {
          const c = m[kind];
          return (
            <section key={`${m.date}-${kind}`} className="card span-6" aria-labelledby={`h-${kind}`}>
              <div className="card-head">
                <h2 id={`h-${kind}`}>{kind === 'morning' ? 'Bilan du matin' : 'Bilan du soir'}</h2>
                <span className={c ? 'tag' : 'tag faint'}>{c ? 'rempli' : 'à remplir'}</span>
              </div>
              {kind === 'evening' && m.prayersDone !== null && <p className="sub" style={{ margin: 0 }}>{m.prayersDone} prière{m.prayersDone > 1 ? 's' : ''} sur 5</p>}
              <CheckinForm kind={kind} date={m.date} initial={c} questions={m.questions[kind]} habits={m.habits[kind]} action={saveCheckin} />
            </section>
          );
        })}
      </div>
    </>
  );
}
