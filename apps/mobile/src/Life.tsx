import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import {
  WORKOUT_KINDS, groupTasks, healthModel, taskInput, todayIn, weighInInput, type HealthModel, type HealthRaw, type TaskRow,
} from '@lifeos/core';
import { supabase } from './supabase';
import { s, type Colors } from './theme';

const nf = (n: number, d = 1) => new Intl.NumberFormat('fr-CA', { maximumFractionDigits: d }).format(n);
function useToday() {
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => {
    supabase!.from('profiles').select('timezone').single().then(({ data }) => setToday(todayIn(data?.timezone ?? 'America/Toronto')));
  }, []);
  return today;
}

/** Santé sur mobile : résumé sur 30 jours et pesée rapide. */
export function Health({ c }: { c: Colors }) {
  const today = useToday();
  const [m, setM] = useState<HealthModel | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [kg, setKg] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!today) return;
    const { data, error } = await supabase!.rpc('health_summary', { p_today: today, p_days: 30 });
    if (error) return setErr(error.message);
    setErr(null); setM(healthModel(data as HealthRaw));
  }, [today]);
  useEffect(() => { load(); }, [load]);

  async function weigh() {
    const p = weighInInput.safeParse({ date: today, weight_kg: kg, body_fat_pct: '' });
    if (!p.success) return setMsg(p.error.issues[0]?.message ?? 'Poids invalide');
    const { data: u } = await supabase!.auth.getUser();
    const { error } = await supabase!.from('weigh_ins').upsert({ ...p.data, user_id: u.user!.id }, { onConflict: 'user_id,date' });
    if (error) return setMsg(error.message);
    setKg(''); setMsg('Pesée enregistrée.'); load();
  }

  if (err) return <Text style={{ color: c.negative }}>Impossible de charger ta santé : {err}</Text>;
  if (!m || !today) return <ActivityIndicator />;
  const card = [s.card, { backgroundColor: c.surface, borderColor: c.border, gap: 8 }];
  return (
    <View style={{ gap: 12 }}>
      <View style={card}>
        <Text style={[s.label, { color: c.muted }]}>POIDS</Text>
        {m.latest ? <Text style={[s.value, { color: c.text }]}>{nf(m.latest.kg)} kg</Text> : <Text style={{ color: c.text3 }}>Aucune pesée.</Text>}
        {m.weightChange !== null && <Text style={{ color: c.text2 }}>{m.weightChange > 0 ? '+' : ''}{nf(m.weightChange)} kg sur 30 jours</Text>}
        <View style={s.row}>
          <TextInput style={[s.input, { flex: 1, borderColor: c.border, color: c.text, backgroundColor: c.bg }]} placeholder="Poids du jour (kg)"
            placeholderTextColor={c.muted} keyboardType="decimal-pad" value={kg} onChangeText={setKg} accessibilityLabel="Poids du jour en kg" />
          <Pressable style={[s.button, { backgroundColor: c.accent }]} onPress={weigh}><Text style={{ color: c.onAccent, fontWeight: '600' }}>Noter</Text></Pressable>
        </View>
        {msg && <Text style={{ color: c.muted }}>{msg}</Text>}
      </View>
      <View style={card}>
        <Text style={[s.label, { color: c.muted }]}>30 DERNIERS JOURS</Text>
        <Text style={{ color: c.text }}>{m.workoutDays === 0 ? 'Aucune séance.' : `${nf(m.perWeek)} séance(s) par semaine · ${m.workoutMinutes} min`}</Text>
        <Text style={{ color: c.text }}>{m.avgSleep === null ? 'Sommeil : aucune donnée.' : `Sommeil moyen ${nf(m.avgSleep)} h`}</Text>
        <Text style={{ color: c.text }}>{m.avgWater === null ? 'Eau : aucune donnée.' : `Eau moyenne ${nf(m.avgWater / 1000)} L`}</Text>
        {m.workouts.slice(0, 5).map((w) => (
          <Text key={w.id} style={{ color: c.text2 }}>{w.date} · {WORKOUT_KINDS[w.kind]}{w.duration_min ? ` · ${w.duration_min} min` : ''}</Text>
        ))}
        <Text style={{ color: c.text3 }}>Les séances se saisissent sur le web pour l’instant.</Text>
      </View>
    </View>
  );
}

/** Tâches sur mobile : à faire, cocher, ajouter. */
export function Tasks({ c }: { c: Colors }) {
  const today = useToday();
  const [tasks, setTasks] = useState<TaskRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!today) return;
    const { data, error } = await supabase!.from('tasks').select('id, title, priority, due_date, recurrence, project_id, goal_id, notes, done_at, done_on')
      .or(`done_at.is.null,done_on.eq.${today}`).limit(500);
    if (error) return setErr(error.message);
    setErr(null); setTasks((data ?? []) as TaskRow[]);
  }, [today]);
  useEffect(() => { load(); }, [load]);

  async function toggle(t: TaskRow) {
    const { error } = t.done_at ? await supabase!.rpc('reopen_task', { p_id: t.id }) : await supabase!.rpc('complete_task', { p_id: t.id, p_today: today });
    if (error) setMsg(error.message); else load();
  }
  async function add() {
    const p = taskInput.safeParse({ title, priority: '2', due_date: today ?? '', recurrence: '', project_id: '', goal_id: '', notes: '' });
    if (!p.success) return setMsg(p.error.issues[0]?.message ?? 'Tâche invalide');
    const { data: u } = await supabase!.auth.getUser();
    const { error } = await supabase!.from('tasks').insert({ ...p.data, user_id: u.user!.id });
    if (error) return setMsg(error.message);
    setTitle(''); setMsg(null); load();
  }

  if (err) return <Text style={{ color: c.negative }}>Impossible de charger tes tâches : {err}</Text>;
  if (!tasks || !today) return <ActivityIndicator />;
  const g = groupTasks(tasks, today);
  const card = [s.card, { backgroundColor: c.surface, borderColor: c.border, gap: 8 }];
  const groups: [string, TaskRow[]][] = [['EN RETARD', g.overdue], ['AUJOURD’HUI', g.today], ['7 PROCHAINS JOURS', g.week], ['SANS DATE', g.someday], ['FAITES AUJOURD’HUI', g.doneToday]];
  return (
    <View style={{ gap: 12 }}>
      <View style={[card, { flexDirection: 'row', gap: 8 }]}>
        <TextInput style={[s.input, { flex: 1, borderColor: c.border, color: c.text, backgroundColor: c.bg }]} placeholder="Tâche pour aujourd’hui"
          placeholderTextColor={c.muted} value={title} onChangeText={setTitle} onSubmitEditing={add} accessibilityLabel="Nouvelle tâche" />
        <Pressable style={[s.button, { backgroundColor: c.accent }]} onPress={add}><Text style={{ color: c.onAccent, fontWeight: '600' }}>Ajouter</Text></Pressable>
      </View>
      {msg && <Text style={{ color: c.negative }}>{msg}</Text>}
      {g.openCount === 0 && g.doneToday.length === 0 && <Text style={{ color: c.text3 }}>Aucune tâche ouverte.</Text>}
      {groups.filter(([, l]) => l.length).map(([label, list]) => (
        <View key={label} style={card}>
          <Text style={[s.label, { color: label === 'EN RETARD' ? c.negative : c.muted }]}>{label}</Text>
          {list.map((t) => (
            <Pressable key={t.id} onPress={() => toggle(t)} accessibilityRole="checkbox" accessibilityState={{ checked: !!t.done_at }}
              accessibilityLabel={t.title} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 4 }}>
              <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: t.done_at ? c.accent : c.border, backgroundColor: t.done_at ? c.accent : 'transparent' }} />
              <Text style={{ color: t.done_at ? c.text3 : c.text, textDecorationLine: t.done_at ? 'line-through' : 'none', flex: 1 }}>
                {t.title}{t.due_date && t.due_date !== today ? ` · ${t.due_date}` : ''}
              </Text>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}
