'use client';
import { useState } from 'react';
import { WORKOUT_KINDS, type WorkoutKind } from '@lifeos/core';

export interface WorkoutInitial {
  id: string; date: string; kind: WorkoutKind; duration_min: number | null; distance_km: number | null; calories: number | null; note: string | null;
  groups: { exercise: string; count: number; reps: number | null; weight_kg: number | null }[];
}
type Row = { exercise: string; sets: string; reps: string; weight_kg: string };
const blank = (): Row => ({ exercise: '', sets: '3', reps: '', weight_kg: '' });

/** Séance : champs communs, puis une ligne par exercice (séries × répétitions @ charge). */
export function WorkoutForm({ today, action, initial }: { today: string; action: (f: FormData) => Promise<void>; initial?: WorkoutInitial }) {
  const [kind, setKind] = useState<WorkoutKind>(initial?.kind ?? 'strength');
  const [rows, setRows] = useState<Row[]>(initial?.groups.length
    ? initial.groups.map((g) => ({ exercise: g.exercise, sets: String(g.count), reps: g.reps === null ? '' : String(g.reps), weight_kg: g.weight_kg === null ? '' : String(g.weight_kg) }))
    : [blank()]);
  const set = (i: number, k: keyof Row, v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const p = initial?.id ?? 'new';
  const v = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n));
  return (
    <form action={action} className="stack-lg" style={{ gap: 'var(--space-3)' }} aria-label={initial ? 'Modifier la séance' : 'Nouvelle séance'}>
      <input type="hidden" name="back" value="/health" />
      {initial && <input type="hidden" name="id" value={initial.id} />}
      <div className="row3">
        <div className="field"><label htmlFor={`${p}-wdate`}>Date</label><input id={`${p}-wdate`} name="date" type="date" max={today} required defaultValue={initial?.date ?? today} /></div>
        <div className="field"><label htmlFor={`${p}-kind`}>Type</label>
          <select id={`${p}-kind`} name="kind" value={kind} onChange={(e) => setKind(e.target.value as WorkoutKind)}>
            {Object.entries(WORKOUT_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        <div className="field"><label htmlFor={`${p}-dur`}>Durée (min)</label><input id={`${p}-dur`} name="duration_min" inputMode="numeric" defaultValue={v(initial?.duration_min)} /></div>
      </div>
      {kind !== 'strength' && (
        <div className="row2">
          <div className="field"><label htmlFor={`${p}-dist`}>Distance (km)</label><input id={`${p}-dist`} name="distance_km" inputMode="decimal" defaultValue={v(initial?.distance_km)} /></div>
          <div className="field"><label htmlFor={`${p}-cal`}>Calories</label><input id={`${p}-cal`} name="calories" inputMode="numeric" defaultValue={v(initial?.calories)} /></div>
        </div>
      )}
      {(kind === 'strength' || rows.some((r) => r.exercise)) && (
        <fieldset className="stack-lg" style={{ gap: 'var(--space-2)', border: 0, padding: 0, margin: 0 }}>
          <legend className="sub-head">Exercices</legend>
          {rows.map((r, i) => (
            <div key={i} className="set-row">
              <input aria-label={`Exercice ${i + 1}`} placeholder="Exercice" maxLength={80} value={r.exercise} onChange={(e) => set(i, 'exercise', e.target.value)} />
              <input aria-label={`Séries ${i + 1}`} inputMode="numeric" placeholder="Séries" value={r.sets} onChange={(e) => set(i, 'sets', e.target.value)} />
              <input aria-label={`Répétitions ${i + 1}`} inputMode="numeric" placeholder="Reps" value={r.reps} onChange={(e) => set(i, 'reps', e.target.value)} />
              <input aria-label={`Charge en kg ${i + 1}`} inputMode="decimal" placeholder="kg" value={r.weight_kg} onChange={(e) => set(i, 'weight_kg', e.target.value)} />
              <button type="button" className="link" aria-label={`Retirer l’exercice ${i + 1}`} onClick={() => setRows((x) => (x.length > 1 ? x.filter((_, j) => j !== i) : [blank()]))}>×</button>
            </div>
          ))}
          <div><button type="button" className="link" onClick={() => setRows((x) => [...x, blank()])}>Ajouter un exercice</button></div>
        </fieldset>
      )}
      <input type="hidden" name="sets" value={JSON.stringify(rows)} />
      <div className="field"><label htmlFor={`${p}-note`}>Note</label><input id={`${p}-note`} name="note" maxLength={2000} defaultValue={initial?.note ?? ''} /></div>
      <div><button className="primary" type="submit">{initial ? 'Enregistrer' : 'Ajouter la séance'}</button></div>
    </form>
  );
}
