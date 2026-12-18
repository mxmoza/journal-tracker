import Link from 'next/link';
import { WORKOUT_KINDS, healthModel, type HealthRaw } from '@lifeos/core';
import { Notices } from '@/components/Finance';
import { WorkoutForm } from '@/components/WorkoutForm';
import { shortDate } from '@/lib/format';
import { financeContext } from '@/lib/finance';
import { deleteWeighIn, deleteWorkout, saveNutrition, saveTargets, saveWeighIn, saveWorkout } from './actions';
import { readFlash } from '@/lib/flash';

export const dynamic = 'force-dynamic';
const nf = (n: number, d = 0) => new Intl.NumberFormat('fr-CA', { maximumFractionDigits: d }).format(n);

export default async function HealthPage({ searchParams }: { searchParams: Promise<{ days?: string; edit?: string; n?: string }> }) {
  const sp = await searchParams;
  const flash = await readFlash(sp.n);
  const days = sp.days === '7' ? 7 : sp.days === '90' ? 90 : 30;
  const { supabase, today } = await financeContext();
  const [h, wi] = await Promise.all([
    supabase.rpc('health_summary', { p_today: today, p_days: days }),
    supabase.from('weigh_ins').select('id, date, weight_kg, body_fat_pct').order('date', { ascending: false }).limit(10),
  ]);
  if (h.error || wi.error) return <p className="notice err" role="alert">Impossible de charger ta santé : {(h.error ?? wi.error)!.message}.</p>;
  const m = healthModel(h.data as HealthRaw);
  const editing = sp.edit ? m.workouts.find((w) => w.id === sp.edit) : undefined;
  const back = `/health?days=${days}`;
  const t = m.targets;
  return (
    <>
      <div className="page-head">
        <h1>Santé</h1>
        <nav className="head-links" aria-label="Période">{[7, 30, 90].map((d) => <Link key={d} href={`/health?days=${d}`} aria-current={d === days ? 'page' : undefined}>{d} jours</Link>)}</nav>
      </div>
      <Notices {...flash} />
      <div className="grid">
        <article className="card span-3" aria-labelledby="h-w"><h2 id="h-w">Poids</h2>
          {m.latest ? <><div className="value">{nf(m.latest.kg, 1)} kg</div>
            <div className="sub">{m.weightChange !== null ? `${m.weightChange > 0 ? '+' : ''}${nf(m.weightChange, 1)} kg sur ${days} jours` : `le ${shortDate(m.latest.date)}`}{m.bmi ? ` · IMC ${nf(m.bmi, 1)}` : ''}</div></>
            : <p className="empty">Aucune pesée.</p>}</article>
        <article className="card span-3" aria-labelledby="h-wo"><h2 id="h-wo">Entraînement</h2>
          {m.workoutDays === 0 ? <p className="empty">Aucune séance sur {days} jours.</p> : <><div className="value">{nf(m.perWeek, 1)}</div>
            <div className="sub">séances par semaine · {nf(m.workoutMinutes)} min{m.cardioMinutes ? ` · cardio ${nf(m.cardioMinutes)} min` : ''}</div></>}</article>
        <article className="card span-3" aria-labelledby="h-sl"><h2 id="h-sl">Sommeil</h2>
          {m.avgSleep === null ? <p className="empty">Aucune donnée. Elle vient du bilan du matin.</p> : <><div className="value">{nf(m.avgSleep, 1)} h</div>
            <div className="sub">moyenne sur {m.sleepDays} nuit{m.sleepDays > 1 ? 's' : ''} notée{m.sleepDays > 1 ? 's' : ''}</div></>}</article>
        <article className="card span-3" aria-labelledby="h-wa"><h2 id="h-wa">Eau</h2>
          {m.avgWater === null ? <p className="empty">Aucune donnée. Elle vient du bilan du soir.</p> : <><div className="value">{nf(m.avgWater / 1000, 1)} L</div>
            <div className="sub">moyenne sur {m.waterDays} jour{m.waterDays > 1 ? 's' : ''}{t.water_ml ? ` · cible ${nf(t.water_ml / 1000, 1)} L` : ''}</div></>}</article>

        <section className="card span-8" aria-labelledby="h-sessions">
          <h2 id="h-sessions">Séances</h2>
          {m.workouts.length === 0 ? <p className="empty">Aucune séance sur cette période.</p> : (
            <ul className="rows">{m.workouts.map((w) => (
              <li key={w.id}>
                <span>{shortDate(w.date)} · {WORKOUT_KINDS[w.kind]}{w.duration_min ? ` · ${w.duration_min} min` : ''}{w.distance_km ? ` · ${nf(Number(w.distance_km), 2)} km` : ''}
                  {w.groups.length > 0 && <><br /><span className="faint">{w.groups.map((g) => `${g.exercise} ${g.count} × ${g.reps ?? '?'}${g.weight_kg ? ` @ ${nf(g.weight_kg, 1)} kg` : ''}`).join(' · ')}</span></>}
                  {w.note && <><br /><span className="faint">{w.note}</span></>}</span>
                <span className="form-foot">
                  {w.volume_kg > 0 && <span className="num faint">{nf(w.volume_kg)} kg soulevés</span>}
                  <Link href={`${back}&edit=${w.id}`}>Modifier</Link>
                  <form action={deleteWorkout}><input type="hidden" name="back" value={back} /><input type="hidden" name="id" value={w.id} /><button className="link" type="submit">Supprimer</button></form>
                </span>
              </li>
            ))}</ul>
          )}
        </section>
        <section className="card span-4" aria-labelledby="h-new-w">
          <h2 id="h-new-w">{editing ? 'Modifier la séance' : 'Nouvelle séance'}</h2>
          <WorkoutForm key={editing?.id ?? 'new'} today={today} action={saveWorkout} initial={editing} />
          {editing && <Link className="card-link" href={back}>Annuler</Link>}
        </section>

        <section className="card span-4" aria-labelledby="h-weigh">
          <h2 id="h-weigh">Pesées</h2>
          {(wi.data ?? []).length === 0 ? <p className="empty">Aucune pesée.</p> : (
            <ul className="rows">{(wi.data ?? []).map((w) => (
              <li key={w.id}><span>{shortDate(w.date)}</span><span className="form-foot"><span className="num">{nf(Number(w.weight_kg), 1)} kg{w.body_fat_pct ? ` · ${nf(Number(w.body_fat_pct), 1)} %` : ''}</span>
                <form action={deleteWeighIn}><input type="hidden" name="back" value={back} /><input type="hidden" name="id" value={w.id} /><button className="link" type="submit" aria-label={`Supprimer la pesée du ${shortDate(w.date)}`}>Supprimer</button></form></span></li>
            ))}</ul>
          )}
          <form action={saveWeighIn} className="inline-form" aria-label="Ajouter une pesée">
            <input type="hidden" name="back" value={back} />
            <div className="row3">
              <div className="field"><label htmlFor="wi-d">Date</label><input id="wi-d" name="date" type="date" max={today} defaultValue={today} required /></div>
              <div className="field"><label htmlFor="wi-k">Poids (kg)</label><input id="wi-k" name="weight_kg" inputMode="decimal" required /></div>
              <div className="field"><label htmlFor="wi-f">Gras (%)</label><input id="wi-f" name="body_fat_pct" inputMode="decimal" /></div>
            </div>
            <div><button className="primary" type="submit">Enregistrer</button></div>
          </form>
        </section>

        <section className="card span-4" aria-labelledby="h-nut">
          <h2 id="h-nut">Nutrition</h2>
          {m.nutritionDays === 0 ? <p className="empty">Rien de saisi sur cette période.</p> : (
            <p className="sub" style={{ margin: 0 }}>
              Moyenne sur {m.nutritionDays} jour{m.nutritionDays > 1 ? 's' : ''} : {m.avgCalories !== null ? `${nf(m.avgCalories)} kcal` : '—'}{t.calories ? ` (cible ${nf(t.calories)})` : ''}
              {' · '}{m.avgProtein !== null ? `${nf(m.avgProtein)} g de protéines` : 'protéines non saisies'}{t.protein_g ? ` (cible ${nf(t.protein_g)})` : ''}
            </p>
          )}
          <form action={saveNutrition} className="inline-form" aria-label="Saisir la nutrition">
            <input type="hidden" name="back" value={back} />
            <div className="row3">
              <div className="field"><label htmlFor="n-d">Date</label><input id="n-d" name="date" type="date" max={today} defaultValue={today} required /></div>
              <div className="field"><label htmlFor="n-c">Calories</label><input id="n-c" name="calories" inputMode="numeric" defaultValue={m.today?.calories ?? ''} /></div>
              <div className="field"><label htmlFor="n-p">Protéines (g)</label><input id="n-p" name="protein_g" inputMode="numeric" defaultValue={m.today?.protein_g ?? ''} /></div>
            </div>
            <div><button className="primary" type="submit">Enregistrer</button></div>
          </form>
        </section>

        <section className="card span-4" aria-labelledby="h-tgt">
          <h2 id="h-tgt">Cibles</h2>
          <form action={saveTargets} className="stack-lg" style={{ gap: 'var(--space-3)' }} aria-label="Cibles quotidiennes">
            <input type="hidden" name="back" value={back} />
            <div className="row2">
              <div className="field"><label htmlFor="t-c">Calories / jour</label><input id="t-c" name="calories_target" inputMode="numeric" defaultValue={t.calories ?? ''} /></div>
              <div className="field"><label htmlFor="t-p">Protéines (g)</label><input id="t-p" name="protein_target_g" inputMode="numeric" defaultValue={t.protein_g ?? ''} /></div>
            </div>
            <div className="row2">
              <div className="field"><label htmlFor="t-w">Eau (ml)</label><input id="t-w" name="water_target_ml" inputMode="numeric" defaultValue={t.water_ml ?? ''} /></div>
              <div className="field"><label htmlFor="t-h">Taille (cm)</label><input id="t-h" name="height_cm" inputMode="decimal" defaultValue={t.height_cm ?? ''} />
                <span className="hint">Pour l’IMC.</span></div>
            </div>
            <div><button className="primary" type="submit">Enregistrer</button></div>
          </form>
        </section>
      </div>
    </>
  );
}
