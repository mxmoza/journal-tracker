import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, SafeAreaView, ScrollView, Text, TextInput, View, useColorScheme } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type { Session } from '@supabase/supabase-js';
import { overviewModel, todayIn, type OverviewModel, type OverviewRaw } from '@lifeos/core';
import { Daily } from './Daily';
import { Finance } from './Finance';
import { Health, Tasks } from './Life';
import { Analytics } from './Analytics';
import * as Notifications from 'expo-notifications';
import { Reminders, setupReminders } from './Reminders';
import { isConfigured, supabase } from './supabase';
import { dark, light, s, type Colors } from './theme';

export default function App() {
  const c = useColorScheme() === 'dark' ? dark : light;
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    // Rafraîchir le jeton seulement quand l'app est au premier plan
    const app = AppState.addEventListener('change', (st) =>
      st === 'active' ? supabase!.auth.startAutoRefresh() : supabase!.auth.stopAutoRefresh());
    return () => { sub.subscription.unsubscribe(); app.remove(); };
  }, []);

  return (
    <SafeAreaView style={[s.root, { backgroundColor: c.bg }]}>
      <StatusBar style="auto" />
      <Text style={[s.brand, { color: c.text }]}>LIFE OS</Text>
      {!isConfigured ? (
        <Text style={{ color: c.muted }}>Supabase n’est pas encore connecté. Renseigne EXPO_PUBLIC_SUPABASE_URL et EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.</Text>
      ) : loading ? (
        <ActivityIndicator />
      ) : session ? (
        <Signed c={c} />
      ) : (
        <Login c={c} />
      )}
    </SafeAreaView>
  );
}



/** Connexion par code à 6 chiffres reçu par courriel (pas de mot de passe). */
function Login({ c }: { c: Colors }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function send() {
    const { error } = await supabase!.auth.signInWithOtp({ email: email.trim() });
    if (error) setMsg(error.message); else { setSent(true); setMsg('Code envoyé par courriel.'); }
  }
  async function verify() {
    const { error } = await supabase!.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
    if (error) setMsg(error.message);
  }

  return (
    <View style={{ gap: 10 }}>
      <TextInput style={[s.input, { borderColor: c.border, color: c.text, backgroundColor: c.surface }]} placeholder="Courriel" placeholderTextColor={c.muted}
        autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      {sent && (
        <TextInput style={[s.input, { borderColor: c.border, color: c.text, backgroundColor: c.surface }]} placeholder="Code à 6 chiffres" placeholderTextColor={c.muted}
          keyboardType="number-pad" value={code} onChangeText={setCode} />
      )}
      <Pressable style={[s.button, { backgroundColor: c.accent }]} onPress={sent ? verify : send}>
        <Text style={{ color: c.onAccent, fontWeight: '600' }}>{sent ? 'Valider le code' : 'Recevoir un code'}</Text>
      </Pressable>
      {msg && <Text style={{ color: c.muted }}>{msg}</Text>}
    </View>
  );
}

/** Écrans mobiles : aperçu, suivi, tâches, santé, finances, stats. */
function Signed({ c }: { c: Colors }) {
  const [tab, setTab] = useState<'overview' | 'daily' | 'tasks' | 'health' | 'finance' | 'stats' | 'reminders'>('overview');
  // Si les notifications sont déjà autorisées, remettre les rappels à jour avec les heures des réglages.
  useEffect(() => {
    Notifications.getPermissionsAsync().then((p) => { if (p.granted) void setupReminders().catch(() => {}); }).catch(() => {});
  }, []);
  return (
    <View style={{ flex: 1, gap: 12 }}>
      <View style={[s.row, { flexWrap: 'wrap' }]} accessibilityRole="tablist">
        {([['overview', 'Aperçu'], ['daily', 'Suivi'], ['tasks', 'Tâches'], ['health', 'Santé'], ['finance', 'Finances'], ['stats', 'Stats'], ['reminders', 'Rappels']] as const).map(([k, l]) => (
          <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} onPress={() => setTab(k)}
            style={[s.chip, { borderColor: tab === k ? c.accent : c.border, backgroundColor: tab === k ? c.accent : 'transparent' }]}>
            <Text style={{ color: tab === k ? c.onAccent : c.text2 }}>{l}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        {tab === 'overview' ? <Overview c={c} /> : tab === 'daily' ? <Daily c={c} /> : tab === 'tasks' ? <Tasks c={c} /> : tab === 'health' ? <Health c={c} /> : tab === 'stats' ? <Analytics c={c} /> : tab === 'reminders' ? <Reminders c={c} /> : <Finance c={c} />}
      </ScrollView>
    </View>
  );
}

function Overview({ c }: { c: Colors }) {
  const [m, setM] = useState<OverviewModel | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    (async () => {
      const { data: profile } = await supabase!.from('profiles').select('timezone').single();
      const { data, error } = await supabase!.rpc('overview', { p_today: todayIn(profile?.timezone ?? 'America/Toronto') });
      if (error) setErr(error.message); else setM(overviewModel(data as OverviewRaw));
    })();
  }, []);
  if (err) return <Text style={{ color: c.negative }}>Impossible de charger l’aperçu : {err}</Text>;
  if (!m) return <ActivityIndicator />;
  const card = [s.card, { backgroundColor: c.surface, borderColor: c.border }];
  return (
    <View style={{ gap: 12 }}>
      <View style={card}>
        <Text style={[s.label, { color: c.muted }]}>PRIÈRES, 7 JOURS</Text>
        {m.prayers.rate7 === null
          ? <Text style={{ color: c.muted, marginTop: 6 }}>Aucun bilan du soir cette semaine.</Text>
          : <Text style={[s.value, { color: c.text }]}>{Math.round(m.prayers.rate7 * 100)} %</Text>}
      </View>
      <View style={card}>
        <Text style={[s.label, { color: c.muted }]}>TÂCHES DU JOUR</Text>
        {m.tasks.list.length === 0
          ? <Text style={{ color: c.muted, marginTop: 6 }}>Rien de prévu pour aujourd’hui.</Text>
          : m.tasks.list.map((t) => <Text key={t.id} style={{ color: c.text, marginTop: 6 }}>{t.title}</Text>)}
      </View>
      <View style={card}>
        <Text style={[s.label, { color: c.muted }]}>VALEUR NETTE</Text>
        {m.money.netWorth === null
          ? <Text style={{ color: c.muted, marginTop: 6 }}>Aucun compte ajouté.</Text>
          : <Text style={[s.value, { color: c.text }]}>{new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' }).format(m.money.netWorth / 100)}</Text>}
      </View>
      <Pressable onPress={() => supabase!.auth.signOut()}>
        <Text style={{ color: c.muted }}>Se déconnecter</Text>
      </Pressable>
    </View>
  );
}
