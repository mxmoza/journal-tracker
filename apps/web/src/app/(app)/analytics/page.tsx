import Link from 'next/link';
import { PERIODS, PERIOD_LABEL, analyticsModel, periodParam, type AnalyticsRaw } from '@lifeos/core';
import { ColumnChart, Delta, Kpi, Observations, WeightLine, nf } from '@/components/Analytics';
import { money, pct } from '@/lib/format';
import { financeContext } from '@/lib/finance';

export const dynamic = 'force-dynamic';

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const sp = await searchParams;
  const days = periodParam(sp.days);
  const { supabase, today } = await financeContext();
  const { data, error } = await supabase.rpc('analytics', { p_today: today, p_days: days });
  if (error) return <p className="notice err" role="alert">Impossible de calculer tes statistiques : {error.message}.</p>;
  const m = analyticsModel(data as AnalyticsRaw);
  const { s, p } = m;
  const per = days === 365 ? 'mois' : days === 90 ? 'semaine' : 'jour';
  return (
    <>
      <div className="page-head">
        <h1>Analytique</h1>
        <nav className="head-links" aria-label="Période">
          {PERIODS.map((d) => <Link key={d} href={`/analytics?days=${d}`} aria-current={d === days ? 'page' : undefined}>{PERIOD_LABEL[d]}</Link>)}
        </nav>
      </div>
      {m.empty ? (
        <section className="card"><p className="empty" style={{ margin: 0 }}>Rien à analyser sur les {PERIOD_LABEL[days]}. Les statistiques apparaîtront dès tes premiers bilans, séances, tâches ou transactions.</p></section>
      ) : (
        <div className="grid">
          <p className="sub span-12" style={{ margin: 0 }}>
            {s.evenings} bilan{s.evenings > 1 ? 's' : ''} du soir et {s.mornings} du matin sur {m.tracked} jour{m.tracked > 1 ? 's' : ''} suivi{m.tracked > 1 ? 's' : ''}
            {m.tracked < days ? ` (depuis ta première donnée)` : ''}. {p ? 'Les écarts comparent à la période précédente de même durée.' : 'Pas encore de période précédente pour comparer.'}
          </p>

          <Kpi id="k-pr" label="Prières" value={s.prayerRate === null ? null : pct(s.prayerRate)} sub={s.fullPrayerDays !== null ? `${s.fullPrayerDays} jour${s.fullPrayerDays > 1 ? 's' : ''} avec les 5` : undefined}>
            <Delta cur={s.prayerRate} prev={p?.prayerRate} kind="pct" /></Kpi>
          <Kpi id="k-wo" label="Entraînement" value={s.workoutsPerWeek === null ? null : `${nf(s.workoutsPerWeek)} / sem.`} sub={s.workoutDays !== null ? `${s.workoutDays} jour${s.workoutDays > 1 ? 's' : ''} · ${nf(s.workoutMinutes ?? 0, 0)} min de séances` : undefined}>
            <Delta cur={s.workoutsPerWeek} prev={p?.workoutsPerWeek} kind="num" /></Kpi>
          <Kpi id="k-tk" label="Tâches faites" value={nf(s.tasksDone, 0)} sub={`${m.tasksOpen} ouverte${m.tasksOpen > 1 ? 's' : ''}${m.tasksOverdue ? `, dont ${m.tasksOverdue} en retard` : ''}${m.goalsAchieved ? ` · ${m.goalsAchieved} objectif${m.goalsAchieved > 1 ? 's' : ''} atteint${m.goalsAchieved > 1 ? 's' : ''}` : ''}`}>
            <Delta cur={s.tasksDone} prev={p?.tasksDone} kind="num" /></Kpi>
          <Kpi id="k-mo" label="Humeur" value={s.mood === null ? null : `${nf(s.mood)}/5`} sub={s.sleep !== null ? `Sommeil moyen ${nf(s.sleep)} h` : undefined}>
            <Delta cur={s.mood} prev={p?.mood} kind="num" /></Kpi>
          <Kpi id="k-qu" label="Coran" value={s.quranMinutes === null ? null : `${nf(s.quranMinutes, 0)} min`} sub="au total sur la période">
            <Delta cur={s.quranMinutes} prev={p?.quranMinutes} kind="num" /></Kpi>
          <Kpi id="k-ex" label="Dépenses" value={s.expense === null ? null : money(s.expense)} sub={s.income !== null ? `Entrées ${money(s.income)}` : undefined}>
            <Delta cur={s.expense} prev={p?.expense} kind="money" better="down" /></Kpi>
          <Kpi id="k-sv" label="Taux d’épargne" value={s.savingsRate === null ? null : pct(s.savingsRate)} sub="(entrées − sorties) / entrées">
            <Delta cur={s.savingsRate} prev={p?.savingsRate} kind="pct" /></Kpi>
          <article className="card span-3" aria-labelledby="k-st"><h2 id="k-st">Séries en cours</h2>
            <ul className="rows">
              <li><span>Bilans du soir</span><span className="num">{m.streaks.checkin} j</span></li>
              <li><span>5 prières</span><span className="num">{m.streaks.prayers} j</span></li>
              <li><span>Entraînement</span><span className="num">{m.streaks.workout} j</span></li>
            </ul>
            <div className="sub">Record 5 prières : {m.streaks.best_prayers} j</div>
          </article>

          <section className="card span-6" aria-labelledby="c-pr"><h2 id="c-pr">Prières par {per}</h2>
            <ColumnChart title={`Prières par ${per}`} unit="Taux" max={1}
              points={m.buckets.map((b) => ({ label: b.label, value: b.s.prayerRate, display: b.s.prayerRate === null ? '' : `${pct(b.s.prayerRate)} (${b.s.evenings} soir${b.s.evenings > 1 ? 's' : ''})` }))} /></section>
          <section className="card span-6" aria-labelledby="c-wo"><h2 id="c-wo">Jours d’entraînement par {per}</h2>
            <ColumnChart title={`Jours d’entraînement par ${per}`} unit="Jours" max={days <= 30 ? 1 : undefined}
              points={m.buckets.map((b) => ({ label: b.label, value: b.s.workoutDays, display: days <= 30 ? (b.s.workoutDays ? 'Oui' : 'Non') : `${b.s.workoutDays} j` }))} /></section>
          <section className="card span-6" aria-labelledby="c-tk"><h2 id="c-tk">Tâches faites par {per}</h2>
            <ColumnChart title={`Tâches faites par ${per}`} unit="Tâches"
              points={m.buckets.map((b) => ({ label: b.label, value: b.s.tasksDone, display: `${b.s.tasksDone}` }))} /></section>
          <section className="card span-6" aria-labelledby="c-ex"><h2 id="c-ex">Dépenses par {per}</h2>
            <ColumnChart title={`Dépenses par ${per}`} unit="Dépenses"
              points={m.buckets.map((b) => ({ label: b.label, value: b.s.expense, display: b.s.expense === null ? '' : money(b.s.expense) }))} /></section>

          <section className="card span-6" aria-labelledby="c-hb"><h2 id="c-hb">Habitudes</h2>
            {m.habits.length === 0 ? <p className="empty">Aucune habitude active.</p> : (
              <ul className="rows">{m.habits.map((h) => (
                <li key={h.id}><span style={{ flex: 1 }}>{h.name}
                  {h.rate !== null && <div className="bar" role="progressbar" aria-label={h.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(h.rate * 100)}><span style={{ width: `${h.rate * 100}%` }} /></div>}</span>
                  <span className="num">{h.rate === null ? <span className="faint">aucun bilan</span> : `${pct(h.rate)} · ${h.done}/${h.possible}`}</span></li>
              ))}</ul>
            )}</section>
          <section className="card span-6" aria-labelledby="c-cat"><h2 id="c-cat">Dépenses par catégorie</h2>
            {m.categories.length === 0 ? <p className="empty">Aucune dépense sur cette période.</p> : (
              <ul className="rows">{m.categories.map((c) => (
                <li key={c.name}><span>{c.name}</span><span className="num">{money(c.cents)}
                  {c.delta !== null && <span className={c.delta > 0 ? 'neg' : 'pos'}> {c.delta > 0 ? '▲' : '▼'} {pct(Math.abs(c.delta))}</span>}</span></li>
              ))}</ul>
            )}</section>

          <section className="card span-6" aria-labelledby="c-w"><h2 id="c-w">Poids</h2>
            <WeightLine weights={m.weights} />
            {m.weightChange !== null && <p className="sub">{m.weightChange > 0 ? '+' : ''}{nf(m.weightChange)} kg entre la première et la dernière pesée de la période.</p>}</section>
          <section className="card span-6" aria-labelledby="c-ev"><h2 id="c-ev">Questions du soir</h2>
            {s.workHours === null && s.food === null && s.sleepPrepRate === null && s.water === null ? <p className="empty">Pas de réponse sur cette période.</p> : (
              <ul className="rows">
                {s.workHours !== null && <li><span>Travail</span><span className="num">{nf(s.workHours)} h / jour</span></li>}
                {s.food !== null && <li><span>Qualité de l’alimentation</span><span className="num">{nf(s.food)}/5</span></li>}
                {s.sleepPrepRate !== null && <li><span>Écrans coupés avant le coucher</span><span className="num">{pct(s.sleepPrepRate)}</span></li>}
                {s.water !== null && <li><span>Eau</span><span className="num">{nf(s.water / 1000)} L / jour</span></li>}
              </ul>
            )}</section>

          <section className="card span-12" aria-labelledby="c-obs"><h2 id="c-obs">Ce que montrent tes données</h2><Observations list={m.observations} /></section>
        </div>
      )}
    </>
  );
}
