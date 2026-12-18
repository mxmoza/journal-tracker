import { AREA_LABEL, goalProgress, type GoalRaw } from '@lifeos/core';
import { Notices } from '@/components/Finance';
import { pct, shortDate } from '@/lib/format';
import { financeContext } from '@/lib/finance';
import { addGoal, addUpdate, deleteGoal, setGoalStatus } from './actions';
import { readFlash } from '@/lib/flash';

export const dynamic = 'force-dynamic';
const nf = (n: number) => new Intl.NumberFormat('fr-CA', { maximumFractionDigits: 2 }).format(Number(n));

function GoalCard({ g }: { g: GoalRaw }) {
  const p = goalProgress(g);
  const unit = g.metric ? ` ${g.metric}` : '';
  return (
    <li className="stack-lg" style={{ gap: 'var(--space-2)' }}>
      <div className="task-row">
        <span className="grow"><strong>{g.title}</strong><br />
          <span className="faint">{[g.area && AREA_LABEL[g.area], g.horizon === 'long' ? 'Long terme' : 'Court terme',
            g.deadline && (g.status === 'active' && g.days_left !== null
              ? g.days_left < 0 ? `échéance passée le ${shortDate(g.deadline)}` : `${g.days_left} j restants (${shortDate(g.deadline)})`
              : `échéance ${shortDate(g.deadline)}`),
            g.tasks_open + g.tasks_done > 0 && `${g.tasks_done}/${g.tasks_open + g.tasks_done} tâches faites`].filter(Boolean).join(' · ')}</span></span>
        {g.status !== 'active' && <span className="faint">{g.status === 'achieved' ? 'Atteint' : 'Abandonné'}</span>}
      </div>
      {p !== null ? (
        <>
          <div className="bar" role="progressbar" aria-label={`Avancement de ${g.title}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)}><span style={{ width: `${p * 100}%` }} /></div>
          <span className="faint">{nf(g.current_value)}{unit} sur {nf(g.target_value!)}{unit} · départ {nf(g.start_value)} · {pct(p)}</span>
        </>
      ) : <span className="faint">Sans cible chiffrée{g.updates.length ? ` · dernière valeur ${nf(g.current_value)}${unit}` : ''}.</span>}
      {g.updates.length > 0 && (
        <span className="faint">Historique : {g.updates.slice(0, 5).map((u) => `${nf(u.value)} le ${shortDate(u.at.slice(0, 10))}${u.note ? ` (${u.note})` : ''}`).join(' · ')}</span>
      )}
      <div className="form-foot" style={{ flexWrap: 'wrap' }}>
        {g.status === 'active' && (
          <form action={addUpdate} className="form-foot" aria-label={`Noter l’avancement de ${g.title}`}>
            <input type="hidden" name="back" value="/goals" /><input type="hidden" name="id" value={g.id} />
            <label className="sr-only" htmlFor={`v-${g.id}`}>Nouvelle valeur</label>
            <input id={`v-${g.id}`} name="value" inputMode="decimal" placeholder="Valeur" required style={{ width: 90 }} />
            <label className="sr-only" htmlFor={`n-${g.id}`}>Note</label>
            <input id={`n-${g.id}`} name="note" placeholder="Note" maxLength={500} style={{ width: 160 }} />
            <button className="link" type="submit">Noter</button>
          </form>
        )}
        {(g.status === 'active' ? [['achieved', 'Marquer atteint'], ['dropped', 'Abandonner']] : [['active', 'Réactiver']]).map(([s, l]) => (
          <form key={s} action={setGoalStatus}><input type="hidden" name="back" value="/goals" /><input type="hidden" name="id" value={g.id} /><input type="hidden" name="status" value={s} />
            <button className="link" type="submit">{l}</button></form>
        ))}
        <form action={deleteGoal}><input type="hidden" name="back" value="/goals" /><input type="hidden" name="id" value={g.id} />
          <button className="link" type="submit" aria-label={`Supprimer ${g.title}`}>Supprimer</button></form>
      </div>
    </li>
  );
}

export default async function GoalsPage({ searchParams }: { searchParams: Promise<{ n?: string }> }) {
  const sp = await searchParams;
  const flash = await readFlash(sp.n);
  const { supabase, today } = await financeContext();
  const { data, error } = await supabase.rpc('goals_summary', { p_today: today });
  if (error) return <p className="notice err" role="alert">Impossible de charger tes objectifs : {error.message}.</p>;
  const goals = (data ?? []) as GoalRaw[];
  const active = goals.filter((g) => g.status === 'active');
  const closed = goals.filter((g) => g.status !== 'active');
  return (
    <>
      <div className="page-head"><h1>Objectifs</h1></div>
      <Notices {...flash} />
      <div className="grid">
        <section className="card span-8" aria-labelledby="g-active">
          <h2 id="g-active">En cours</h2>
          {active.length === 0 ? <p className="empty">Aucun objectif en cours.</p> : <ul className="rows">{active.map((g) => <GoalCard key={g.id} g={g} />)}</ul>}
          {closed.length > 0 && <>
            <h3 className="sub-head">Terminés ou abandonnés</h3>
            <ul className="rows">{closed.map((g) => <GoalCard key={g.id} g={g} />)}</ul>
          </>}
        </section>
        <section className="card span-4" aria-labelledby="g-new">
          <h2 id="g-new">Nouvel objectif</h2>
          <form action={addGoal} className="stack-lg" style={{ gap: 'var(--space-3)' }} aria-label="Nouvel objectif">
            <input type="hidden" name="back" value="/goals" />
            <div className="field"><label htmlFor="g-title">Objectif</label><input id="g-title" name="title" required maxLength={120} /></div>
            <div className="row2">
              <div className="field"><label htmlFor="g-area">Domaine</label>
                <select id="g-area" name="area" defaultValue=""><option value="">Aucun</option>{Object.entries(AREA_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
              <div className="field"><label htmlFor="g-hz">Horizon</label>
                <select id="g-hz" name="horizon" defaultValue="short"><option value="short">Court terme</option><option value="long">Long terme</option></select></div>
            </div>
            <div className="row3">
              <div className="field"><label htmlFor="g-start">Départ</label><input id="g-start" name="start_value" inputMode="decimal" placeholder="0" /></div>
              <div className="field"><label htmlFor="g-target">Cible</label><input id="g-target" name="target_value" inputMode="decimal" /></div>
              <div className="field"><label htmlFor="g-metric">Unité</label><input id="g-metric" name="metric" maxLength={40} placeholder="kg, pages…" /></div>
            </div>
            <span className="hint">Une cible plus basse que le départ (perdre du poids) se compte à la baisse.</span>
            <div className="field"><label htmlFor="g-dl">Échéance</label><input id="g-dl" name="deadline" type="date" min={today} /></div>
            <div><button className="primary" type="submit">Ajouter</button></div>
          </form>
        </section>
      </div>
    </>
  );
}
