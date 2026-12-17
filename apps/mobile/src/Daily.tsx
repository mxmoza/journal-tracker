import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import {
  PRAYERS, dayModel, parseCheckin, todayIn, visibleQuestions,
  type Answer, type DailyQuestion, type DayModel, type DayRaw, type Slot,
} from '@lifeos/core';
import { supabase } from './supabase';
import { s, type Colors } from './theme';

const PRAYER_LABEL = { fajr: 'Fajr', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha' } as const;
type Fields = Record<string, boolean | number | string | null>;
const toNum = (t: string) => (t.trim() === '' ? null : Number(t.replace(',', '.')));

/** Suivi quotidien sur mobile : mêmes règles et même enregistrement que le web. */
export function Daily({ c }: { c: Colors }) {
  const [today, setToday] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [kind, setKind] = useState<Slot>(new Date().getHours() < 14 ? 'morning' : 'evening');
  const [m, setM] = useState<DayModel | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    supabase!.from('profiles').select('timezone').single().then(({ data }) => {
      const t = todayIn(data?.timezone ?? 'America/Toronto');
      setToday(t); setDate(t);
    });
  }, []);

  const load = useCallback(async () => {
    if (!date || !today) return;
    setM(null);
    const { data, error } = await supabase!.rpc('daily_day', { p_date: date });
    if (error) setErr(error.message); else { setErr(null); setM(dayModel(data as DayRaw, today)); }
  }, [date, today]);
  useEffect(() => { load(); }, [load]);

  if (err) return <Text style={{ color: c.negative }}>Impossible de charger la journée : {err}</Text>;
  if (!m || !today) return <ActivityIndicator />;

  return (
    <View style={{ gap: 12 }}>
      <View style={[s.row, { alignItems: 'center', justifyContent: 'space-between' }]}>
        <Pressable accessibilityLabel="Jour précédent" onPress={() => setDate(m.prev)} hitSlop={12}><Text style={{ color: c.text, fontSize: 20 }}>‹</Text></Pressable>
        <Text style={{ color: c.text }}>{m.isToday ? 'Aujourd’hui' : new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${m.date}T12:00:00Z`))}</Text>
        <Pressable accessibilityLabel="Jour suivant" disabled={!m.next} onPress={() => m.next && setDate(m.next)} hitSlop={12}>
          <Text style={{ color: m.next ? c.text : c.text3, fontSize: 20 }}>›</Text></Pressable>
      </View>
      <View style={s.row}>
        {(['morning', 'evening'] as const).map((k) => (
          <Chip key={k} c={c} on={kind === k} label={`${k === 'morning' ? 'Matin' : 'Soir'}${m[k] ? ' ✓' : ''}`} onPress={() => setKind(k)} />
        ))}
      </View>
      <CheckinCard key={`${m.date}-${kind}`} c={c} m={m} kind={kind} today={today} onSaved={load} />
    </View>
  );
}

function CheckinCard({ c, m, kind, today, onSaved }: { c: Colors; m: DayModel; kind: Slot; today: string; onSaved: () => void }) {
  const initial = m[kind];
  const [fields, setFields] = useState<Fields>(() => {
    const keys = kind === 'morning' ? ['mood', 'sleep_quality', 'sleep_hours', 'note']
      : ['mood', ...PRAYERS, 'quran_minutes', 'workout_done', 'cardio_minutes', 'water_ml', 'note'];
    return Object.fromEntries(keys.map((k) => {
      const v = initial ? (initial as unknown as Record<string, unknown>)[k] : null;
      return [k, v === null || v === undefined ? null : typeof v === 'string' && k !== 'note' ? Number(v) : (v as Fields[string])];
    }));
  });
  const [answers, setAnswers] = useState<Record<string, Answer>>(() => ({ ...(initial?.answers ?? {}) }));
  const [hv, setHv] = useState<Record<string, number>>(() => Object.fromEntries(m.habits[kind].map((h) => [h.id, h.value])));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const shown = useMemo(() => visibleQuestions(m.questions[kind], answers), [m, kind, answers]);
  const set = (k: string, v: Fields[string]) => setFields((f) => ({ ...f, [k]: v }));
  const input = [s.input, { borderColor: c.border, color: c.text, backgroundColor: c.surface }];

  async function save() {
    setBusy(true);
    const habits = m.habits[kind];
    const r = parseCheckin({ kind, date: m.date, fields, answers, habits: hv }, { today, questions: m.questions[kind], habits });
    if (!r.ok) { setMsg({ ok: false, text: r.error }); setBusy(false); return; }
    const { error } = await supabase!.rpc('save_checkin', r.payload);
    setBusy(false);
    if (error) setMsg({ ok: false, text: 'Enregistrement impossible : ' + error.message });
    else { setMsg({ ok: true, text: 'Bilan enregistré.' }); onSaved(); }
  }

  const numField = (label: string, k: string) => (
    <View style={{ gap: 6 }} key={k}>
      <Text style={{ color: c.muted }}>{label}</Text>
      <NumInput style={input} value={fields[k] as number | null} onChange={(v) => set(k, v)} />
    </View>
  );

  return (
    <View style={[s.card, { backgroundColor: c.surface, borderColor: c.border, gap: 14 }]}>
      {kind === 'evening' && (
        <View style={{ gap: 6 }}>
          <Text style={{ color: c.muted }}>Prières</Text>
          <View style={s.row}>
            {PRAYERS.map((p) => <Chip key={p} c={c} on={fields[p] === true} label={PRAYER_LABEL[p]} onPress={() => set(p, fields[p] === true ? false : true)} />)}
          </View>
        </View>
      )}
      {kind === 'morning' ? (
        <>
          <Scale c={c} label="Humeur au réveil" value={fields.mood as number | null} onChange={(v) => set('mood', v)} />
          <Scale c={c} label="Qualité du sommeil" value={fields.sleep_quality as number | null} onChange={(v) => set('sleep_quality', v)} />
          {numField('Heures de sommeil', 'sleep_hours')}
        </>
      ) : (
        <>
          {numField('Coran (minutes)', 'quran_minutes')}
          <YesNo c={c} label="Entraînement fait ?" value={fields.workout_done as boolean | null} onChange={(v) => set('workout_done', v)} />
          {numField('Cardio (minutes)', 'cardio_minutes')}
          {numField('Eau (ml)', 'water_ml')}
        </>
      )}
      {shown.map((q) => <Question key={q.key} c={c} q={q} value={answers[q.key]} onChange={(v) => setAnswers((a) => ({ ...a, [q.key]: v }))} />)}
      {m.habits[kind].length > 0 && (
        <View style={{ gap: 6 }}>
          <Text style={{ color: c.muted }}>Habitudes</Text>
          {m.habits[kind].map((h) => h.kind === 'boolean'
            ? <Chip key={h.id} c={c} on={(hv[h.id] ?? 0) > 0} label={h.name} onPress={() => setHv((x) => ({ ...x, [h.id]: (x[h.id] ?? 0) > 0 ? 0 : 1 }))} />
            : (
              <View key={h.id} style={{ gap: 4 }}>
                <Text style={{ color: c.text }}>{h.name}{h.target ? ` · objectif ${h.target}${h.kind === 'duration' ? ' min' : ''}` : ''}</Text>
                <NumInput style={input} value={hv[h.id] || null} onChange={(v) => setHv((x) => ({ ...x, [h.id]: Math.max(0, v ?? 0) }))} />
              </View>
            ))}
        </View>
      )}
      {kind === 'evening' && <Scale c={c} label="Humeur de la journée" value={fields.mood as number | null} onChange={(v) => set('mood', v)} />}
      <View style={{ gap: 6 }}>
        <Text style={{ color: c.muted }}>{kind === 'morning' ? 'Note' : 'Bilan personnel'}</Text>
        <TextInput style={[input, { minHeight: 80, textAlignVertical: 'top' }]} multiline maxLength={4000} value={(fields.note as string | null) ?? ''} onChangeText={(t) => set('note', t)} />
      </View>
      <Pressable disabled={busy} style={[s.button, { backgroundColor: c.accent, opacity: busy ? 0.6 : 1 }]} onPress={save}>
        <Text style={{ color: c.onAccent, fontWeight: '600' }}>{busy ? 'Enregistrement…' : initial ? 'Mettre à jour' : 'Enregistrer'}</Text>
      </Pressable>
      {msg && <Text accessibilityLiveRegion="polite" style={{ color: msg.ok ? c.positive : c.negative }}>{msg.text}</Text>}
    </View>
  );
}

/** Garde le texte tapé (« 7, » en cours de saisie) et ne remonte que le nombre. */
function NumInput({ style, value, onChange }: { style: object[]; value: number | null; onChange: (v: number | null) => void }) {
  const [text, setText] = useState(value === null ? '' : String(value));
  return (
    <TextInput style={style} keyboardType="decimal-pad" value={text} onChangeText={(t) => {
      setText(t);
      const n = toNum(t);
      onChange(n !== null && Number.isFinite(n) ? n : null);
    }} />
  );
}

export function Chip({ c, on, label, onPress }: { c: Colors; on: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={onPress}
      style={[s.chip, { borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accent : 'transparent' }]}>
      <Text style={{ color: on ? c.onAccent : c.text2 }}>{label}</Text>
    </Pressable>
  );
}

function Scale({ c, label, value, onChange }: { c: Colors; label: string; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: c.muted }}>{label}</Text>
      <View style={s.row}>{[1, 2, 3, 4, 5].map((n) => <Chip key={n} c={c} on={value === n} label={String(n)} onPress={() => onChange(value === n ? null : n)} />)}</View>
    </View>
  );
}

function YesNo({ c, label, value, onChange }: { c: Colors; label: string; value: boolean | null; onChange: (v: boolean | null) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: c.muted }}>{label}</Text>
      <View style={s.row}>
        <Chip c={c} on={value === true} label="Oui" onPress={() => onChange(value === true ? null : true)} />
        <Chip c={c} on={value === false} label="Non" onPress={() => onChange(value === false ? null : false)} />
      </View>
    </View>
  );
}

function Question({ c, q, value, onChange }: { c: Colors; q: DailyQuestion; value: Answer; onChange: (v: Answer) => void }) {
  const input = [s.input, { borderColor: c.border, color: c.text, backgroundColor: c.surface }];
  switch (q.answer_type) {
    case 'boolean': return <YesNo c={c} label={q.label} value={typeof value === 'boolean' ? value : null} onChange={(v) => onChange(v ?? undefined)} />;
    case 'scale': return <Scale c={c} label={q.label} value={typeof value === 'number' ? value : null} onChange={(v) => onChange(v ?? undefined)} />;
    case 'choice':
      return (
        <View style={{ gap: 6 }}>
          <Text style={{ color: c.muted }}>{q.label}</Text>
          <View style={s.row}>{(q.options ?? []).map((o) => <Chip key={o} c={c} on={value === o} label={o} onPress={() => onChange(value === o ? undefined : o)} />)}</View>
        </View>
      );
    case 'number':
      return (
        <View style={{ gap: 6 }}>
          <Text style={{ color: c.muted }}>{q.label}</Text>
          <NumInput style={input} value={typeof value === 'number' ? value : null} onChange={(v) => onChange(v ?? undefined)} />
        </View>
      );
    default:
      return (
        <View style={{ gap: 6 }}>
          <Text style={{ color: c.muted }}>{q.label}</Text>
          <TextInput style={input} multiline maxLength={2000} value={typeof value === 'string' ? value : ''} onChangeText={(t) => onChange(t)} />
        </View>
      );
  }
}

