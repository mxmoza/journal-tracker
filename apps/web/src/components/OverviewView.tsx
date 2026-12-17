import Link from 'next/link';
import type { OverviewModel } from '@lifeos/core';
import { longDate, money, pct, shortDate, weekdayInitial } from '@/lib/format';

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="empty" style={{ margin: 0 }}>{children}</p>;
}

/** Aperçu : affiche le modèle tel quel ; chaque carte a un état vide quand rien n'est enregistré. */
export function OverviewView({ m, name }: { m: OverviewModel; name?: string | null }) {
  const { prayers, workout, tasks, money: fin, weight, goals, checkins } = m;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Bonjour{name ? `, ${name}` : ''}</h1>
          <p className="muted" style={{ margin: '4px 0 0', textTransform: 'capitalize' }}>{longDate(m.today)}</p>
        </div>
      </div>

      <section className="grid" aria-label="Aperçu de la journée">
        <article className="card span-4" aria-labelledby="t-today">
          <h2 id="t-today">Aujourd’hui</h2>
          <div className="status"><span className={`mark${checkins.morning ? ' done' : ''}`}>{checkins.morning ? '✓' : ''}</span>Bilan du matin {checkins.morning ? 'fait' : 'à faire'}</div>
          <div className="status"><span className={`mark${checkins.evening ? ' done' : ''}`}>{checkins.evening ? '✓' : ''}</span>Bilan du soir {checkins.evening ? 'fait' : 'à faire'}</div>
          <p className="faint" style={{ margin: 0, fontSize: 'var(--font-xs)' }}>Les bilans arrivent à la phase 2.</p>
        </article>

        <article className="card span-4" aria-labelledby="t-prayers">
          <h2 id="t-prayers">Prières, 7 jours</h2>
          {prayers.rate7 === null ? (
            <Empty>Aucun bilan du soir cette semaine.</Empty>
          ) : (
            <>
              <div className="value">{pct(prayers.rate7)}</div>
              <div className="sub">
                {prayers.streak ? `${prayers.streak} jour${prayers.streak > 1 ? 's' : ''} de suite avec les 5` : 'Pas de série en cours'}
              </div>
            </>
          )}
          <div className="dots" role="img" aria-label={prayers.week.map((d) => `${shortDate(d.date)} : ${d.done} sur 5`).join(', ')}>
            {prayers.week.map((d) => (
              <span key={d.date} style={{ display: 'grid', gap: 4, justifyItems: 'center' }}>
                <span className={`dot${d.state === 'full' ? ' on' : d.state === 'partial' ? ' part' : ''}`} />
                <span className="faint" style={{ fontSize: 10 }}>{weekdayInitial(d.date)}</span>
              </span>
            ))}
          </div>
        </article>

        <article className="card span-4" aria-labelledby="t-workout">
          <h2 id="t-workout">Entraînement, 7 jours</h2>
          {workout.days7 === null ? (
            <Empty>Aucun entraînement noté.</Empty>
          ) : (
            <>
              <div className="value">{workout.days7} <span className="sub">jour{workout.days7 > 1 ? 's' : ''}</span></div>
              <div className="sub">{workout.streak ? `Série : ${workout.streak} jour${workout.streak > 1 ? 's' : ''}` : 'Pas de série en cours'}</div>
            </>
          )}
        </article>

        <article className="card span-8" aria-labelledby="t-tasks">
          <h2 id="t-tasks">Tâches du jour</h2>
          {tasks.list.length === 0 ? (
            <Empty>{tasks.doneToday > 0 ? `Tout est fait (${tasks.doneToday} aujourd’hui).` : 'Rien de prévu pour aujourd’hui.'}</Empty>
          ) : (
            <>
              <div className="sub">
                {tasks.dueToday} aujourd’hui{tasks.overdue > 0 && <span className="neg"> · {tasks.overdue} en retard</span>}
                {tasks.doneToday > 0 && ` · ${tasks.doneToday} faite${tasks.doneToday > 1 ? 's' : ''}`}
              </div>
              <ul className="rows">
                {tasks.list.map((t) => (
                  <li key={t.id}>
                    <span>{t.title}</span>
                    {t.due_date && t.due_date < m.today
                      ? <span className="tag neg">{shortDate(t.due_date)}</span>
                      : <span className="tag">P{t.priority}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </article>

        <article className="card span-4" aria-labelledby="t-goals">
          <h2 id="t-goals">Objectifs</h2>
          {goals.next ? (
            <>
              <div className="sub">{goals.next.title}</div>
              {goals.next.progress !== null && (
                <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(goals.next.progress * 100)}
                  style={{ height: 6, background: 'var(--surface-2)', borderRadius: 99 }}>
                  <div style={{ width: `${goals.next.progress * 100}%`, height: '100%', background: 'var(--accent)', borderRadius: 99 }} />
                </div>
              )}
              <div className="faint" style={{ fontSize: 'var(--font-xs)' }}>Échéance {shortDate(goals.next.deadline)} · {goals.active} actif{goals.active > 1 ? 's' : ''}</div>
            </>
          ) : goals.active > 0 ? (
            <div className="value">{goals.active}</div>
          ) : (
            <Empty>Aucun objectif actif.</Empty>
          )}
        </article>

        <article className="card span-4" aria-labelledby="t-networth">
          <h2 id="t-networth">Valeur nette</h2>
          {fin.netWorth === null ? <Empty>Aucun compte ajouté.</Empty> : <div className={`value${fin.netWorth < 0 ? ' neg' : ''}`}>{money(fin.netWorth)}</div>}
        </article>

        <article className="card span-4" aria-labelledby="t-month">
          <h2 id="t-month">Ce mois-ci</h2>
          {fin.monthNet === null ? (
            <Empty>Aucune transaction ce mois-ci.</Empty>
          ) : (
            <>
              <div className={`value ${fin.monthNet >= 0 ? 'pos' : 'neg'}`}>{fin.monthNet >= 0 ? '+' : ''}{money(fin.monthNet)}</div>
              <div className="sub num">Revenus {money(fin.monthIncome!)} · Dépenses {money(fin.monthExpense!)}</div>
            </>
          )}
        </article>

        <article className="card span-4" aria-labelledby="t-weight">
          <h2 id="t-weight">Poids</h2>
          {weight === null ? (
            <Empty>Aucune pesée enregistrée.</Empty>
          ) : (
            <>
              <div className="value num">{weight.kg.toLocaleString('fr-CA')} <span className="sub">kg</span></div>
              <div className="sub">
                {weight.delta30 === null ? `Pesée du ${shortDate(weight.date)}` : `${weight.delta30 > 0 ? '+' : ''}${weight.delta30.toLocaleString('fr-CA')} kg en 30 jours`}
              </div>
            </>
          )}
        </article>
      </section>

      <p className="faint" style={{ fontSize: 'var(--font-xs)', marginTop: 'var(--space-5)' }}>
        Chiffres calculés à partir de tes données enregistrées. <Link href="/settings">Paramètres</Link>
      </p>
    </>
  );
}
