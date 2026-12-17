import Link from 'next/link';
import type { MonthModel } from '@lifeos/core';
import { pct } from '@/lib/format';

const monthLabel = (m: string) =>
  new Intl.DateTimeFormat('fr-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-15T12:00:00Z`));
const dayName = (iso: string) => new Intl.DateTimeFormat('fr-CA', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));

/** Mois en grille. Seuls les jours réellement saisis portent une valeur. */
export function HistoryMonth({ m, today }: { m: MonthModel; today: string }) {
  const s = m.summary;
  return (
    <div className="stack-lg">
      <div className="day-nav">
        <Link href={`/daily/history?month=${m.prev}`} aria-label="Mois précédent">‹</Link>
        <span style={{ textTransform: 'capitalize' }}>{monthLabel(m.month)}</span>
        {m.next ? <Link href={`/daily/history?month=${m.next}`} aria-label="Mois suivant">›</Link> : <span className="faint" aria-hidden>›</span>}
      </div>

      {s.daysLogged === 0 ? (
        <p className="empty">Aucun bilan ce mois-ci.</p>
      ) : (
        <div className="grid">
          <div className="card span-4"><h2>Jours remplis</h2><div className="value">{s.daysLogged}</div></div>
          <div className="card span-4"><h2>Prières</h2><div className="value">{s.prayerRate === null ? '—' : pct(s.prayerRate)}</div>
            <div className="sub">sur {s.eveningDays} bilan{s.eveningDays > 1 ? 's' : ''} du soir</div></div>
          <div className="card span-4"><h2>Entraînement</h2><div className="value">{s.workoutDays}</div><div className="sub">jour{s.workoutDays > 1 ? 's' : ''}</div></div>
        </div>
      )}

      <div className="month" role="grid" aria-label={monthLabel(m.month)}>
        <div className="month-row" role="row">
          {m.weeks[0]!.map((c) => <div key={c.date} role="columnheader" className="month-dow">{dayName(c.date)}</div>)}
        </div>
        {m.weeks.map((w) => (
          <div key={w[0]!.date} className="month-row" role="row">
            {w.map((c) => {
              const day = Number(c.date.slice(8));
              if (!c.inMonth) return <div key={c.date} role="gridcell" className="month-cell out" />;
              const e = c.entry;
              const label = e
                ? `${day} : ${[e.morning && 'matin', e.evening && 'soir'].filter(Boolean).join(' et ')}${e.prayers !== null ? `, ${e.prayers} prières sur 5` : ''}${e.workout ? ', entraînement' : ''}`
                : `${day} : aucun bilan`;
              const inner = (
                <>
                  <span className={c.date === today ? 'month-day today' : 'month-day'}>{day}</span>
                  {e && (
                    <span className="month-marks" aria-hidden>
                      {e.prayers !== null && <span className="num">{e.prayers}/5</span>}
                      {e.workout && <span className="month-dot" />}
                    </span>
                  )}
                </>
              );
              return c.future
                ? <div key={c.date} role="gridcell" className="month-cell future" aria-label={`${day}`}>{inner}</div>
                : <Link key={c.date} role="gridcell" href={`/daily?date=${c.date}`} className={e ? 'month-cell has' : 'month-cell'} aria-label={label}>{inner}</Link>;
            })}
          </div>
        ))}
      </div>
      <p className="faint" style={{ fontSize: 'var(--font-xs)', margin: 0 }}>Le chiffre est le nombre de prières notées dans le bilan du soir ; le point marque un entraînement. Touche un jour pour l’ouvrir ou le remplir.</p>
    </div>
  );
}
