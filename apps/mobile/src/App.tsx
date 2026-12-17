import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View, useColorScheme } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type { Session } from '@supabase/supabase-js';
import { prayerRate, todayIn, addDays, type EveningCheckin } from '@lifeos/core';
import { isConfigured, supabase } from './supabase';

const light = { bg: '#f7f7f5', surface: '#ffffff', border: '#e3e3df', text: '#1c1c1a', muted: '#5f5f5a', accent: '#2f4a3f' };
const dark = { bg: '#121211', surface: '#1a1a19', border: '#2e2e2b', text: '#ececea', muted: '#a5a5a0', accent: '#8fb5a2' };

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
        <Overview c={c} />
      ) : (
        <Login c={c} />
      )}
    </SafeAreaView>
  );
}

type Colors = typeof light;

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
        <Text style={{ color: c.bg, fontWeight: '600' }}>{sent ? 'Valider le code' : 'Recevoir un code'}</Text>
      </Pressable>
      {msg && <Text style={{ color: c.muted }}>{msg}</Text>}
    </View>
  );
}

function Overview({ c }: { c: Colors }) {
  const [rate, setRate] = useState<ReturnType<typeof prayerRate> | null>(null);
  useEffect(() => {
    const today = todayIn('America/Toronto');
    supabase!.from('checkins').select('date, fajr, dhuhr, asr, maghrib, isha, workout_done')
      .eq('kind', 'evening').gte('date', addDays(today, -29))
      .then(({ data }) => setRate(prayerRate((data ?? []) as EveningCheckin[], today, 30)));
  }, []);
  return (
    <View style={{ gap: 12 }}>
      <View style={[s.card, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Text style={{ color: c.muted, fontSize: 12 }}>PRIÈRES, 30 JOURS</Text>
        {rate?.rate == null
          ? <Text style={{ color: c.muted, marginTop: 6 }}>Aucun bilan du soir enregistré.</Text>
          : <Text style={{ color: c.text, fontSize: 26, fontWeight: '600' }}>{Math.round(rate.rate * 100)} %</Text>}
      </View>
      <Pressable onPress={() => supabase!.auth.signOut()}>
        <Text style={{ color: c.muted }}>Se déconnecter</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, padding: 24 },
  brand: { fontSize: 13, letterSpacing: 1.2, fontWeight: '600', marginVertical: 24 },
  input: { borderWidth: 1, borderRadius: 8, padding: 12, fontSize: 16 },
  button: { borderRadius: 8, padding: 14, alignItems: 'center' },
  card: { borderWidth: 1, borderRadius: 10, padding: 18 },
});
