import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Switch, Text, TextInput, View } from 'react-native';
import {
  AREA_LABEL, CALENDAR_LABEL, addDays, agendaDays, goalProgress, normalizeAmount, settingsInput,
  type CalendarItem, type GoalRaw,
} from '@lifeos/core';
import { supabase } from './supabase';
import { useToday } from './Life';
import { setupReminders } from './Reminders';
import { s, type Colors } from './theme';

const nf = (n: number) => new Intl.NumberFormat('fr-CA', { maximumFractionDigits: 2 }).format(n);
const dayLabel = (d: string) => new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));

/** Objectifs : avancement et nouvelle valeur. */
export function Goals({ c }: { c: Colors }) {
  const today = useToday();
  const [goals, setGoals] = useState<GoalRaw[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!today) return;
    const { data, error } = await supabase!.rpc('goals_summary', { p_today: today });
    if (error) return setErr(error.message);
    setGoals(data as GoalRaw[]);
  }, [today]);
  useEffect(() => { load(); }, [load]);

  async function update(g: GoalRaw) {
    const raw = (vals[g.id] ?? '').trim();
    const value = Number(normalizeAmount(raw));
    if (!raw || !Number.isFinite(value)) return setMsg('Valeur invalide');
    const { data, error } = await supabase!.rpc('add_goal_update', { p_goal: g.id, p_value: value, p_note: null });
    if (error) return setMsg(error.message);
    setVals((v) => ({ ...v, [g.id]: '' }));
    setMsg((data as { reached?: boolean } | null)?.reached ? 'Bravo, objectif atteint !' : 'Avancement noté.');
    load();
  }

  if (err) return <Text style={{ color: c.negative }}>Impossible de charger tes objectifs : {err}</Text>;
  if (!goals) return <ActivityIndicator />;
  const card = [s.card, { backgroundColor: c.surface, borderColor: c.border, gap: 8 }];
  const active = goals.filter((g) => g.status === 'active');
  return (
    <View style={{ gap: 12 }}>
      {msg && <Text style={{ color: c.text2 }}>{msg}</Text>}
      {active.length === 0 && <Text style={{ color: c.text3 }}>Aucun objectif actif. Ils se créent sur le web pour l’instant.</Text>}
      {active.map((g) => {
        const p = goalProgress(g);
        return (
          <View key={g.id} style={card}>
            <Text style={[s.label, { color: c.muted }]}>{g.area ? AREA_LABEL[g.area].toUpperCase() : 'OBJECTIF'}{g.days_left !== null ? ` · ${g.days_left < 0 ? 'ÉCHÉANCE PASSÉE' : `${g.days_left} J`}` : ''}</Text>
            <Text style={{ color: c.text, fontWeight: '600' }}>{g.title}</Text>
            {p !== null ? (
              <>
                <View style={{ height: 8, borderRadius: 4, backgroundColor: c.surface2 }} accessibilityRole="progressbar"
                  accessibilityValue={{ min: 0, max: 100, now: Math.round(p * 100) }}>
                  <View style={{ height: 8, borderRadius: 4, width: `${Math.round(p * 100)}%`, backgroundColor: c.accent }} />
                </View>
                <Text style={{ color: c.text2 }}>{nf(g.current_value)} sur {nf(g.target_value!)}{g.metric ? ` ${g.metric}` : ''} · {Math.round(p * 100)} %</Text>
                <View style={s.row}>
                  <TextInput style={[s.input, { flex: 1, borderColor: c.border, color: c.text, backgroundColor: c.bg }]} placeholder="Nouvelle valeur"
                    placeholderTextColor={c.muted} keyboardType="decimal-pad" value={vals[g.id] ?? ''} accessibilityLabel={`Nouvelle valeur pour ${g.title}`}
                    onChangeText={(t) => setVals((v) => ({ ...v, [g.id]: t }))} />
                  <Pressable style={[s.button, { backgroundColor: c.accent }]} onPress={() => update(g)}><Text style={{ color: c.onAccent, fontWeight: '600' }}>Noter</Text></Pressable>
                </View>
              </>
            ) : (
              <Text style={{ color: c.text3 }}>{g.tasks_done} tâche(s) faite(s), {g.tasks_open} ouverte(s).</Text>
            )}
          </View>
        );
      })}
      {goals.length > active.length && <Text style={{ color: c.text3 }}>{goals.length - active.length} objectif(s) atteint(s) ou abandonné(s), visibles sur le web.</Text>}
    </View>
  );
}

/** Agenda : les 14 prochains jours, lus du calendrier. */
export function Agenda({ c }: { c: Colors }) {
  const today = useToday();
  const [items, setItems] = useState<CalendarItem[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!today) return;
    supabase!.rpc('calendar_range', { p_from: today, p_to: addDays(today, 13), p_today: today })
      .then(({ data, error }) => (error ? setErr(error.message) : setItems(data as CalendarItem[])));
  }, [today]);
  if (err) return <Text style={{ color: c.negative }}>Impossible de charger l’agenda : {err}</Text>;
  if (!items || !today) return <ActivityIndicator />;
  const days = agendaDays(items, today);
  const card = [s.card, { backgroundColor: c.surface, borderColor: c.border, gap: 6 }];
  if (days.length === 0) return <Text style={{ color: c.text3 }}>Rien de prévu dans les 14 prochains jours.</Text>;
  return (
    <View style={{ gap: 12 }}>
      {days.map((d) => (
        <View key={d.date} style={card}>
          <Text style={[s.label, { color: d.date === today ? c.accent : c.muted }]}>{d.date === today ? 'AUJOURD’HUI' : dayLabel(d.date).toUpperCase()}</Text>
          {d.items.map((it) => (
            <Text key={`${it.kind}-${it.id}`} style={{ color: it.done ? c.text3 : c.text }}>
              {CALENDAR_LABEL[it.kind]} · {it.title}{it.cents ? ` · ${new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' }).format(it.cents / 100)}` : ''}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

type Prefs = {
  morning_time: string; evening_time: string; morning_enabled: boolean; evening_enabled: boolean; task_reminders: boolean;
  weekly_report: boolean; monthly_report: boolean; bill_reminders: boolean; budget_alerts: boolean; goal_reminders: boolean;
  email_enabled: boolean; push_enabled: boolean;
};
type Profile = { display_name: string | null; timezone: string; theme: 'system' | 'light' | 'dark'; height_cm: number | null };
const TOGGLES: [keyof Prefs, string][] = [
  ['morning_enabled', 'Rappel du bilan du matin'], ['evening_enabled', 'Rappel du bilan du soir'], ['task_reminders', 'Rappels de tâches'],
  ['bill_reminders', 'Paiements prévus demain'], ['budget_alerts', 'Budget dépassé'], ['goal_reminders', 'Échéances d’objectif'],
  ['weekly_report', 'Rapport de la semaine'], ['monthly_report', 'Rapport du mois'], ['push_enabled', 'Notifications sur le téléphone'], ['email_enabled', 'Courriel'],
];

/** Réglages : heures et types de rappels, mêmes règles que le web. */
export function Settings({ c }: { c: Colors }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    Promise.all([
      supabase!.from('profiles').select('display_name, timezone, theme, height_cm').single(),
      supabase!.from('notification_prefs').select('*').single(),
    ]).then(([p, n]) => {
      if (p.error || n.error) return setMsg((p.error ?? n.error)!.message);
      setProfile(p.data as Profile);
      const d = n.data as Prefs;
      setPrefs({ ...d, morning_time: d.morning_time.slice(0, 5), evening_time: d.evening_time.slice(0, 5) });
    });
  }, []);

  async function save() {
    if (!profile || !prefs) return;
    const parsed = settingsInput.safeParse({
      ...prefs, display_name: profile.display_name ?? '', timezone: profile.timezone, theme: profile.theme,
      height_cm: profile.height_cm === null ? '' : String(profile.height_cm),
    });
    if (!parsed.success) return setMsg(parsed.error.issues[0]?.message ?? 'Valeur invalide');
    const { data: u } = await supabase!.auth.getUser();
    const { display_name: _n, timezone: _t, theme: _th, height_cm: _h, ...np } = parsed.data;
    const { error } = await supabase!.from('notification_prefs').update(np).eq('user_id', u.user!.id);
    if (error) return setMsg(error.message);
    // Les rappels locaux suivent les nouvelles heures
    await setupReminders().catch(() => null);
    setMsg('Réglages enregistrés.');
  }

  if (!prefs || !profile) return msg ? <Text style={{ color: c.negative }}>{msg}</Text> : <ActivityIndicator />;
  const card = [s.card, { backgroundColor: c.surface, borderColor: c.border, gap: 10 }];
  const input = [s.input, { borderColor: c.border, color: c.text, backgroundColor: c.bg, flex: 1 }];
  return (
    <View style={{ gap: 12 }}>
      <View style={card}>
        <Text style={[s.label, { color: c.muted }]}>HEURES DES BILANS</Text>
        <View style={s.row}>
          <TextInput style={input} value={prefs.morning_time} onChangeText={(t) => setPrefs({ ...prefs, morning_time: t })} accessibilityLabel="Heure du bilan du matin, HH:MM" placeholder="07:00" placeholderTextColor={c.muted} />
          <TextInput style={input} value={prefs.evening_time} onChangeText={(t) => setPrefs({ ...prefs, evening_time: t })} accessibilityLabel="Heure du bilan du soir, HH:MM" placeholder="21:30" placeholderTextColor={c.muted} />
        </View>
        <Text style={{ color: c.text3, fontSize: 12 }}>Par quart d’heure (ex. 06:45). Fuseau : {profile.timezone}.</Text>
      </View>
      <View style={card}>
        <Text style={[s.label, { color: c.muted }]}>RAPPELS</Text>
        {TOGGLES.map(([k, label]) => (
          <View key={k} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: c.text, flex: 1 }}>{label}</Text>
            <Switch value={prefs[k] as boolean} onValueChange={(v) => setPrefs({ ...prefs, [k]: v })} accessibilityLabel={label} />
          </View>
        ))}
      </View>
      <Pressable style={[s.button, { backgroundColor: c.accent }]} onPress={save}><Text style={{ color: c.onAccent, fontWeight: '600' }}>Enregistrer</Text></Pressable>
      {msg && <Text style={{ color: c.text2 }}>{msg}</Text>}
      <Pressable onPress={() => supabase!.auth.signOut()}><Text style={{ color: c.muted }}>Se déconnecter</Text></Pressable>
      <DeleteAccount c={c} />
    </View>
  );
}

/** Suppression du compte depuis l'app (exigée par l'App Store). La base exige le mot SUPPRIMER. */
function DeleteAccount({ c }: { c: Colors }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState<string | null>(null);
  async function remove() {
    if (confirm.trim() !== 'SUPPRIMER') return setErr('Tape SUPPRIMER pour confirmer.');
    const { error } = await supabase!.rpc('delete_my_account', { p_confirm: 'SUPPRIMER' });
    if (error) return setErr('Suppression impossible pour le moment.');
    await supabase!.auth.signOut();
  }
  if (!open) return <Pressable onPress={() => setOpen(true)} accessibilityRole="button"><Text style={{ color: c.negative }}>Supprimer mon compte</Text></Pressable>;
  return (
    <View style={[s.card, { backgroundColor: c.surface, borderColor: c.negative, gap: 8 }]}>
      <Text style={{ color: c.text }}>Tout est effacé pour de bon : compte, historique et réglages. L’export complet de tes données est dans les paramètres du site web.</Text>
      <TextInput style={[s.input, { borderColor: c.border, color: c.text, backgroundColor: c.bg }]} value={confirm} onChangeText={setConfirm}
        autoCapitalize="characters" autoCorrect={false} accessibilityLabel="Tape SUPPRIMER pour confirmer" placeholder="SUPPRIMER" placeholderTextColor={c.muted} />
      <View style={s.row}>
        <Pressable style={[s.button, { backgroundColor: c.negative, flex: 1 }]} onPress={remove} accessibilityRole="button"><Text style={{ color: c.onAccent, fontWeight: '600' }}>Supprimer définitivement</Text></Pressable>
        <Pressable style={[s.button, { borderColor: c.border, borderWidth: 1, flex: 1 }]} onPress={() => { setOpen(false); setConfirm(''); setErr(null); }}><Text style={{ color: c.text }}>Annuler</Text></Pressable>
      </View>
      {err && <Text style={{ color: c.negative }}>{err}</Text>}
    </View>
  );
}
