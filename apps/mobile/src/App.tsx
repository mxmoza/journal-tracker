import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, SafeAreaView, ScrollView, Text, TextInput, View, useColorScheme } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type { Session } from '@supabase/supabase-js';
import { MOBILE_BAR, MOBILE_MORE, MOBILE_TABS, overviewModel, tabForLink, todayIn, type MobileTab, type OverviewModel, type OverviewRaw } from '@lifeos/core';
import { Daily } from './Daily';
import { Finance } from './Finance';
import { Health, Tasks } from './Life';
import { Analytics } from './Analytics';
import { Agenda, Goals, Settings } from './More';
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

/** Écrans mobiles : 4 onglets en bas plus « Plus », comme sur le web. */
function Signed({ c }: { c: Colors }) {
  const [tab, setTab] = useState<MobileTab>('overview');
  // Si les notifications sont déjà autorisées, remettre les rappels à jour avec les heures des réglages.
  useEffect(() => {
    Notifications.getPermissionsAsync().then((p) => { if (p.granted) void setupReminders().catch(() => {}); }).catch(() => {});
  }, []);
  // Toucher un rappel ouvre l'onglet qui correspond à son lien.
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!last) return;
    const link = last.notification.request.content.data?.link;
    setTab(tabForLink(typeof link === 'string' ? link : null));
  }, [last]);

  const screen = tab === 'overview' ? <Overview c={c} /> : tab === 'daily' ? <Daily c={c} /> : tab === 'tasks' ? <Tasks c={c} />
    : tab === 'finance' ? <Finance c={c} /> : tab === 'health' ? <Health c={c} /> : tab === 'goals' ? <Goals c={c} />
    : tab === 'agenda' ? <Agenda c={c} /> : tab === 'stats' ? <Analytics c={c} /> : tab === 'reminders' ? <Reminders c={c} />
    : tab === 'settings' ? <Settings c={c} /> : <MoreMenu c={c} onPick={setTab} />;
  const inMore = MOBILE_MORE.includes(tab);
  return (
    <View style={{ flex: 1 }}>
      <Text style={[s.title, { color: c.text }]} accessibilityRole="header">{MOBILE_TABS[tab]}</Text>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }} keyboardShouldPersistTaps="handled">{screen}</ScrollView>
      <View style={[s.tabbar, { borderColor: c.border, backgroundColor: c.bg }]} accessibilityRole="tablist">
        {MOBILE_BAR.map((k) => {
          const on = tab === k || (k === 'more' && inMore);
          return (
            <Pressable key={k} onPress={() => setTab(k)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={s.tabItem}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: on ? c.accent : 'transparent' }} />
              <Text style={{ color: on ? c.text : c.text3, fontSize: 12, fontWeight: on ? '600' : '400' }}>{MOBILE_TABS[k]}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function MoreMenu({ c, onPick }: { c: Colors; onPick: (t: MobileTab) => void }) {
  return (
    <View style={{ gap: 8 }}>
      {MOBILE_MORE.map((k) => (
        <Pressable key={k} onPress={() => onPick(k)} accessibilityRole="button"
          style={[s.card, { backgroundColor: c.surface, borderColor: c.border, paddingVertical: 14 }]}>
          <Text style={{ color: c.text, fontSize: 16 }}>{MOBILE_TABS[k]}</Text>
        </Pressable>
      ))}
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
    </View>
  );
}
