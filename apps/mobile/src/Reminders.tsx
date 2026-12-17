import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { localReminders, NOTIFICATION_LABEL, type NotificationRow, type ReminderPrefs } from '@lifeos/core';
import { supabase } from './supabase';
import { s, type Colors } from './theme';

// Afficher les rappels même quand l'app est ouverte
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

type Setup = { permission: boolean; push: 'registered' | 'no-project' | 'failed' | 'off'; local: number };

/**
 * Prépare les rappels du téléphone :
 * - push (calculés par le serveur, qui sait si le bilan est déjà fait) si un projet EAS existe ;
 * - sinon, rappels locaux aux heures choisies dans les réglages, en secours.
 */
export async function setupReminders(): Promise<Setup> {
  const { data: prefs } = await supabase!.from('notification_prefs')
    .select('morning_time, evening_time, morning_enabled, evening_enabled, push_enabled').single();
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', { name: 'Rappels', importance: Notifications.AndroidImportance.DEFAULT });
  }
  const current = await Notifications.getPermissionsAsync();
  const perm = current.granted ? current : await Notifications.requestPermissionsAsync();
  if (!perm.granted) return { permission: false, push: 'off', local: 0 };

  let push: Setup['push'] = 'off';
  if (prefs?.push_enabled) {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) push = 'no-project';
    else {
      try {
        const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
        const { data: claims } = await supabase!.auth.getClaims();
        const uid = claims?.claims?.sub;
        const { error } = await supabase!.from('push_tokens')
          .upsert({ user_id: uid, token, platform: Platform.OS === 'ios' ? 'ios' : 'android' }, { onConflict: 'user_id,token', ignoreDuplicates: true });
        push = error ? 'failed' : 'registered';
      } catch {
        push = 'failed';
      }
    }
  }

  // Rappels locaux seulement si le push ne marche pas, pour éviter les doublons.
  await Notifications.cancelAllScheduledNotificationsAsync();
  let local = 0;
  if (push !== 'registered' && prefs) {
    for (const r of localReminders(prefs as ReminderPrefs)) {
      await Notifications.scheduleNotificationAsync({
        identifier: r.id,
        content: { title: r.title, body: r.body },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: r.hour, minute: r.minute },
      });
      local++;
    }
  }
  return { permission: true, push, local };
}

/** Onglet Rappels : état des notifications du téléphone et boîte de rappels. */
export function Reminders({ c }: { c: Colors }) {
  const [rows, setRows] = useState<NotificationRow[] | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    const { data, error } = await supabase!.from('notifications')
      .select('id, kind, title, body, link, created_at, read_at').order('created_at', { ascending: false }).limit(30);
    if (error) setErr(error.message); else setRows((data ?? []) as NotificationRow[]);
  }
  useEffect(() => { void load(); }, []);

  async function activate() {
    setBusy(true);
    try { setSetup(await setupReminders()); } catch (e) { setErr(e instanceof Error ? e.message : 'Erreur'); }
    setBusy(false);
  }
  async function readAll() {
    const { error } = await supabase!.rpc('mark_all_notifications_read');
    if (error) setErr(error.message); else void load();
  }

  const card = [s.card, { backgroundColor: c.surface, borderColor: c.border }];
  const unread = rows?.filter((n) => !n.read_at).length ?? 0;
  return (
    <View style={{ gap: 12 }}>
      <View style={card}>
        <Text style={[s.label, { color: c.muted }]}>CE TÉLÉPHONE</Text>
        {setup === null ? (
          <Text style={{ color: c.text2, marginTop: 6 }}>Active les rappels pour recevoir tes bilans et tâches sur ce téléphone, aux heures choisies dans les réglages.</Text>
        ) : !setup.permission ? (
          <Text style={{ color: c.negative, marginTop: 6 }}>Notifications refusées. Tu peux les autoriser dans les réglages du téléphone.</Text>
        ) : (
          <Text style={{ color: c.text2, marginTop: 6 }}>
            {setup.push === 'registered' ? 'Rappels du serveur activés sur ce téléphone.'
              : setup.push === 'no-project' ? 'Push pas encore branché (projet Expo à créer). '
              : setup.push === 'failed' ? 'Inscription push impossible pour l’instant. '
              : 'Push désactivé dans les réglages. '}
            {setup.local > 0 ? `${setup.local === 1 ? '1 rappel quotidien programmé' : `${setup.local} rappels quotidiens programmés`} sur le téléphone.` : ''}
          </Text>
        )}
        <Pressable style={[s.button, { backgroundColor: c.accent, marginTop: 10 }]} onPress={activate} disabled={busy}>
          <Text style={{ color: c.onAccent, fontWeight: '600' }}>{busy ? 'Un instant…' : setup ? 'Mettre à jour' : 'Activer les rappels'}</Text>
        </Pressable>
      </View>

      <View style={card}>
        <Text style={[s.label, { color: c.muted }]}>RAPPELS{unread ? ` · ${unread} NON LU${unread > 1 ? 'S' : ''}` : ''}</Text>
        {err && <Text style={{ color: c.negative, marginTop: 6 }}>{err}</Text>}
        {rows === null ? <ActivityIndicator /> : rows.length === 0 ? (
          <Text style={{ color: c.muted, marginTop: 6 }}>Aucun rappel pour l’instant.</Text>
        ) : rows.map((n) => (
          <View key={n.id} style={{ marginTop: 10 }}>
            <Text style={{ color: c.muted, fontSize: 12 }}>{NOTIFICATION_LABEL[n.kind] ?? n.kind}{n.read_at ? '' : ' · non lu'}</Text>
            <Text style={{ color: n.read_at ? c.text2 : c.text, fontWeight: '600' }}>{n.title}</Text>
            <Text style={{ color: c.text2 }}>{n.body}</Text>
          </View>
        ))}
        {unread > 0 && (
          <Pressable onPress={readAll} style={{ marginTop: 10 }}><Text style={{ color: c.text2 }}>Tout marquer lu</Text></Pressable>
        )}
      </View>
    </View>
  );
}
