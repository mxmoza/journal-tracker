'use client';
import { useActionState, useMemo, useState } from 'react';
import { PRAYERS, visibleQuestions, type Answer, type CheckinRow, type DailyQuestion, type Habit, type Slot } from '@lifeos/core';

export type SaveState = { ok: boolean; message: string | null };
type Action = (prev: SaveState, form: FormData) => Promise<SaveState>;

const PRAYER_LABEL: Record<(typeof PRAYERS)[number], string> = { fajr: 'Fajr', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha' };
const SCALE = [1, 2, 3, 4, 5] as const;

type Fields = Record<string, boolean | number | string | null>;

function initialFields(kind: Slot, c: CheckinRow | null): Fields {
  const keys = kind === 'morning'
    ? ['mood', 'sleep_quality', 'sleep_hours', 'note']
    : ['mood', ...PRAYERS, 'quran_minutes', 'workout_done', 'cardio_minutes', 'water_ml', 'note'];
  return Object.fromEntries(keys.map((k) => {
    const v = c ? (c as unknown as Record<string, unknown>)[k] : null;
    return [k, v === undefined || v === null ? null : typeof v === 'string' && k !== 'note' ? Number(v) : (v as Fields[string])];
  }));
}

const num = (s: string) => (s.trim() === '' ? null : Number(s.replace(',', '.')));

/** Bilan du matin ou du soir. Les questions conditionnelles apparaissent selon les réponses. */
export function CheckinForm({ kind, date, initial, questions, habits, action }: {
  kind: Slot; date: string; initial: CheckinRow | null; questions: DailyQuestion[];
  habits: (Habit & { value: number })[]; action: Action;
}) {
  const [state, formAction, pending] = useActionState(action, { ok: false, message: null });
  const [fields, setFields] = useState<Fields>(() => initialFields(kind, initial));
  const [answers, setAnswers] = useState<Record<string, Answer>>(() => ({ ...(initial?.answers ?? {}) }));
  const [hv, setHv] = useState<Record<string, number>>(() => Object.fromEntries(habits.map((h) => [h.id, h.value])));
  const shown = useMemo(() => visibleQuestions(questions, answers), [questions, answers]);
  const set = (k: string, v: Fields[string]) => setFields((f) => ({ ...f, [k]: v }));
  const answer = (k: string, v: Answer) => setAnswers((a) => ({ ...a, [k]: v }));
  const activeHabits = habits.filter((h) => h.active || h.value > 0);
  const id = (k: string) => `${kind}-${k}`;

  return (
    <form action={formAction} className="checkin">
      <input type="hidden" name="payload" value={JSON.stringify({ kind, date, fields, answers, habits: hv })} />

      {kind === 'evening' && (
        <fieldset className="field">
          <legend>Prières</legend>
          <div className="pills">
            {PRAYERS.map((p) => (
              <label key={p} className="pill">
                <input type="checkbox" checked={fields[p] === true} onChange={(e) => set(p, e.target.checked)} />
                <span>{PRAYER_LABEL[p]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {kind === 'morning' ? (
        <>
          <Scale legend="Humeur au réveil" name={id('mood')} value={fields.mood as number | null} onChange={(v) => set('mood', v)} />
          <Scale legend="Qualité du sommeil" name={id('sleep_quality')} value={fields.sleep_quality as number | null} onChange={(v) => set('sleep_quality', v)} />
          <NumberField id={id('sleep_hours')} label="Heures de sommeil" step={0.25} max={24} value={fields.sleep_hours as number | null} onChange={(v) => set('sleep_hours', v)} />
        </>
      ) : (
        <div className="row2">
          <NumberField id={id('quran')} label="Coran (minutes)" step={1} max={1440} value={fields.quran_minutes as number | null} onChange={(v) => set('quran_minutes', v)} />
          <NumberField id={id('water')} label="Eau (ml)" step={50} max={20000} value={fields.water_ml as number | null} onChange={(v) => set('water_ml', v)} />
          <YesNo legend="Entraînement fait ?" name={id('workout')} value={fields.workout_done as boolean | null} onChange={(v) => set('workout_done', v)} />
          <NumberField id={id('cardio')} label="Cardio (minutes)" step={1} max={1440} value={fields.cardio_minutes as number | null} onChange={(v) => set('cardio_minutes', v)} />
        </div>
      )}

      {shown.map((q) => <QuestionField key={q.key} q={q} name={id(`q-${q.key}`)} value={answers[q.key]} onChange={(v) => answer(q.key, v)} />)}

      {activeHabits.length > 0 && (
        <fieldset className="field">
          <legend>Habitudes</legend>
          <div className="habit-list">
            {activeHabits.map((h) => h.kind === 'boolean' ? (
              <label key={h.id} className="check">
                <input type="checkbox" checked={(hv[h.id] ?? 0) > 0} onChange={(e) => setHv((x) => ({ ...x, [h.id]: e.target.checked ? 1 : 0 }))} />
                {h.name}{!h.active && <span className="faint"> (archivée)</span>}
              </label>
            ) : (
              <div key={h.id} className="habit-num">
                <label htmlFor={id(`h-${h.id}`)}>{h.name}{h.target ? <span className="faint"> · objectif {h.target}{h.kind === 'duration' ? ' min' : ''}</span> : null}</label>
                <input id={id(`h-${h.id}`)} type="number" min={0} step={1} inputMode="numeric" value={hv[h.id] || ''}
                  onChange={(e) => setHv((x) => ({ ...x, [h.id]: Math.max(0, num(e.target.value) ?? 0) }))} />
              </div>
            ))}
          </div>
        </fieldset>
      )}

      {kind === 'evening' && <Scale legend="Humeur de la journée" name={id('mood')} value={fields.mood as number | null} onChange={(v) => set('mood', v)} />}

      <div className="field">
        <label htmlFor={id('note')}>{kind === 'morning' ? 'Note' : 'Bilan personnel'}</label>
        <textarea id={id('note')} rows={3} maxLength={4000} value={(fields.note as string | null) ?? ''} onChange={(e) => set('note', e.target.value)} />
      </div>

      <div className="form-foot">
        <button className="primary" type="submit" disabled={pending}>{pending ? 'Enregistrement…' : initial ? 'Mettre à jour' : 'Enregistrer'}</button>
        {state.message && <span role={state.ok ? 'status' : 'alert'} className={state.ok ? 'pos' : 'neg'}>{state.message}</span>}
      </div>
    </form>
  );
}

function Scale({ legend, name, value, onChange }: { legend: string; name: string; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <fieldset className="field">
      <legend>{legend}</legend>
      <div className="segmented scale">
        {SCALE.map((n) => (
          <label key={n}>
            <input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)} onClick={() => value === n && onChange(null)} />
            <span>{n}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function YesNo({ legend, name, value, onChange }: { legend: string; name: string; value: boolean | null; onChange: (v: boolean | null) => void }) {
  return (
    <fieldset className="field">
      <legend>{legend}</legend>
      <div className="segmented">
        {([[true, 'Oui'], [false, 'Non']] as const).map(([v, l]) => (
          <label key={l}>
            <input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} onClick={() => value === v && onChange(null)} />
            <span>{l}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function NumberField({ id, label, step, max, value, onChange }: { id: string; label: string; step: number; max: number; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="number" min={0} max={max} step={step} inputMode="decimal" value={value ?? ''} onChange={(e) => onChange(num(e.target.value))} />
    </div>
  );
}

function QuestionField({ q, name, value, onChange }: { q: DailyQuestion; name: string; value: Answer; onChange: (v: Answer) => void }) {
  switch (q.answer_type) {
    case 'boolean':
      return <YesNo legend={q.label} name={name} value={typeof value === 'boolean' ? value : null} onChange={(v) => onChange(v ?? undefined)} />;
    case 'scale':
      return <Scale legend={q.label} name={name} value={typeof value === 'number' ? value : null} onChange={(v) => onChange(v ?? undefined)} />;
    case 'number':
      return <NumberField id={name} label={q.label} step={0.5} max={100000} value={typeof value === 'number' ? value : null} onChange={(v) => onChange(v ?? undefined)} />;
    case 'choice':
      return (
        <fieldset className="field">
          <legend>{q.label}</legend>
          <div className="segmented wrap">
            {(q.options ?? []).map((o) => (
              <label key={o}>
                <input type="radio" name={name} checked={value === o} onChange={() => onChange(o)} onClick={() => value === o && onChange(undefined)} />
                <span>{o}</span>
              </label>
            ))}
          </div>
        </fieldset>
      );
    default:
      return (
        <div className="field">
          <label htmlFor={name}>{q.label}</label>
          <textarea id={name} rows={2} maxLength={2000} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)} />
        </div>
      );
  }
}
