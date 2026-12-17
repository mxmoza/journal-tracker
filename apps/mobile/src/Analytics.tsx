import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { PERIODS, PERIOD_LABEL, analyticsModel, formatCAD, todayIn, type AnalyticsModel, type AnalyticsRaw, type Period } from '@lifeos/core';
import { Chip } from './Daily';
import { supabase } from './supabase';
import { s, type Colors } from './theme';

const nf = (n: number) => new Intl.NumberFormat('fr-CA', { maximumFractionDigits: 1 }).format(n);
const pc = (r: number) => `${Math.round(r * 100)} %`;

/** Statistiques sur mobile : mêmes calculs que le web, à partir de la fonction SQL analytics(). */
export function Analytics({ c }: { c: Colors }) {
  const [days, setDays] = useState<Period>(30);
  const [m, setM] = useState<AnalyticsModel | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    (async () => {
      setM(null);
      const { data: profile } = await supabase!.from('profiles').select('timezone').single();
      const { data, error } = await supabase!.rpc('analytics', { p_today: todayIn(profile?.timezone ?? 'America/Toronto'), p_days: days });
      if (error) setErr(error.message); else { setErr(null); setM(analyticsModel(data as AnalyticsRaw)); }
    })();
  }, [days]);
  const card = [s.card, { backgroundColor: c.surface, borderColor: c.border, gap: 6 }];
  const line = (label: string, v: string | null) => (
    <View key={label} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={{ color: c.text2 }}>{label}</Text><Text style={{ color: v === null ? c.text3 : c.text }}>{v ?? 'pas de donnée'}</Text>
    </View>
  );
  return (
    <View style={{ gap: 12 }}>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {PERIODS.map((d) => <Chip key={d} c={c} on={d === days} label={PERIOD_LABEL[d]} onPress={() => setDays(d)} />)}
      </View>
      {err ? <Text style={{ color: c.negative }}>Impossible de calculer tes statistiques : {err}</Text>
        : !m ? <ActivityIndicator />
        : m.empty ? <Text style={{ color: c.text3 }}>Rien à analyser sur cette période pour l’instant.</Text> : (
          <>
            <View style={card}>
              <Text style={[s.label, { color: c.muted }]}>SUR {PERIOD_LABEL[days].toUpperCase()}</Text>
              {line('Prières', m.s.prayerRate === null ? null : pc(m.s.prayerRate))}
              {line('Entraînement', m.s.workoutsPerWeek === null ? null : `${nf(m.s.workoutsPerWeek)} / semaine`)}
              {line('Tâches faites', String(m.s.tasksDone))}
              {line('Humeur', m.s.mood === null ? null : `${nf(m.s.mood)}/5`)}
              {line('Sommeil', m.s.sleep === null ? null : `${nf(m.s.sleep)} h`)}
              {line('Dépenses', m.s.expense === null ? null : formatCAD(m.s.expense, 'fr-CA'))}
              {line('Taux d’épargne', m.s.savingsRate === null ? null : pc(m.s.savingsRate))}
              <Text style={{ color: c.text3 }}>{m.s.evenings} bilan(s) du soir sur {m.tracked} jour(s) suivi(s).</Text>
            </View>
            <View style={card}>
              <Text style={[s.label, { color: c.muted }]}>SÉRIES EN COURS</Text>
              {line('Bilans du soir', `${m.streaks.checkin} j`)}
              {line('5 prières', `${m.streaks.prayers} j`)}
              {line('Entraînement', `${m.streaks.workout} j`)}
            </View>
            {m.habits.length > 0 && (
              <View style={card}>
                <Text style={[s.label, { color: c.muted }]}>HABITUDES</Text>
                {m.habits.map((h) => line(h.name, h.rate === null ? null : `${pc(h.rate)} (${h.done}/${h.possible})`))}
              </View>
            )}
            <Text style={{ color: c.text3 }}>Graphiques détaillés sur le web.</Text>
          </>
        )}
    </View>
  );
}
