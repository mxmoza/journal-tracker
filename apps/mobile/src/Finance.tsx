import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import {
  financeModel, formatCAD, todayIn, transactionForm, type FinanceModel, type FinanceSummaryRaw,
} from '@lifeos/core';
import { Chip } from './Daily';
import { supabase } from './supabase';
import { s, type Colors } from './theme';

const money = (c: number) => formatCAD(c, 'fr-CA');
type Cat = { id: string; name: string; kind: 'income' | 'expense' };

/** Finances sur mobile : résumé réel et saisie rapide ; mêmes règles que le web. */
export function Finance({ c }: { c: Colors }) {
  const [today, setToday] = useState<string | null>(null);
  const [m, setM] = useState<FinanceModel | null>(null);
  const [cats, setCats] = useState<Cat[]>([]);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    supabase!.from('profiles').select('timezone').single().then(({ data }) => setToday(todayIn(data?.timezone ?? 'America/Toronto')));
  }, []);
  const load = useCallback(async () => {
    if (!today) return;
    await supabase!.rpc('apply_recurring', { p_today: today });
    const [sum, cat] = await Promise.all([
      supabase!.rpc('finance_summary', { p_today: today, p_month: `${today.slice(0, 7)}-01` }),
      supabase!.from('categories').select('id, name, kind').order('name'),
    ]);
    if (sum.error || cat.error) return setErr((sum.error ?? cat.error)!.message);
    setErr(null); setM(financeModel(sum.data as FinanceSummaryRaw)); setCats((cat.data ?? []) as Cat[]);
  }, [today]);
  useEffect(() => { load(); }, [load]);

  if (err) return <Text style={{ color: c.negative }}>Impossible de charger tes finances : {err}</Text>;
  if (!m || !today) return <ActivityIndicator />;
  const card = [s.card, { backgroundColor: c.surface, borderColor: c.border, gap: 8 }];
  return (
    <View style={{ gap: 12 }}>
      <View style={card}>
        <Text style={[s.label, { color: c.muted }]}>VALEUR NETTE</Text>
        {m.netWorth === null ? <Text style={{ color: c.text3 }}>Ajoute un compte sur le web pour la calculer.</Text>
          : <Text style={[s.value, { color: m.netWorth < 0 ? c.negative : c.text }]}>{money(m.netWorth)}</Text>}
      </View>
      <View style={card}>
        <Text style={[s.label, { color: c.muted }]}>CE MOIS-CI</Text>
        {m.month.txCount === 0 ? <Text style={{ color: c.text3 }}>Aucune transaction ce mois-ci.</Text> : (
          <Text style={{ color: c.text }}>Entrées {money(m.month.income)} · Sorties {money(m.month.expense)}</Text>
        )}
        {m.budgets.map((b) => (
          <Text key={b.id} style={{ color: b.over ? c.negative : c.text2 }}>{b.name} : {money(b.spent_cents)} / {money(b.limit_cents)}</Text>
        ))}
        {m.duplicates > 0 && <Text style={{ color: c.warning }}>{m.duplicates} groupe(s) de doublons possibles, à vérifier sur le web.</Text>}
      </View>
      {m.accounts.length > 0 && (
        <View style={card}>
          <Text style={[s.label, { color: c.muted }]}>COMPTES</Text>
          {m.accounts.map((a) => (
            <View key={a.id} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: c.text }}>{a.name}</Text>
              <Text style={{ color: c.text2 }}>{money(a.balance_cents)}{a.liability ? ' dû' : ''}</Text>
            </View>
          ))}
        </View>
      )}
      {m.accounts.length > 0 && <QuickAdd c={c} today={today} accounts={m.accounts} cats={cats} onSaved={load} />}
      <Text style={{ color: c.text3, fontSize: 12 }}>Synchronisation bancaire pas encore branchée. Import CSV, budgets et rapports sont sur le web.</Text>
    </View>
  );
}

function QuickAdd({ c, today, accounts, cats, onSaved }: {
  c: Colors; today: string; accounts: FinanceModel['accounts']; cats: Cat[]; onSaved: () => void;
}) {
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [amount, setAmount] = useState('');
  const [account, setAccount] = useState(accounts[0]!.id);
  const [cat, setCat] = useState<string | null>(null);
  const [desc, setDesc] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const input = [s.input, { borderColor: c.border, color: c.text }];

  async function save() {
    const p = transactionForm.safeParse({ type, account_id: account, to_account_id: '', category_id: cat ?? '', amount, date: today, description: desc });
    if (!p.success) return setMsg({ ok: false, text: p.error.issues[0]?.message ?? 'Transaction invalide' });
    setBusy(true);
    const { data: u } = await supabase!.auth.getUser();
    const { error } = await supabase!.from('transactions').insert({ ...p.data, user_id: u.user?.id });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: 'Ajout impossible : ' + error.message });
    setAmount(''); setDesc(''); setMsg({ ok: true, text: 'Transaction ajoutée.' });
    onSaved();
  }
  return (
    <View style={[s.card, { backgroundColor: c.surface, borderColor: c.border, gap: 10 }]}>
      <Text style={[s.label, { color: c.muted }]}>AJOUTER</Text>
      <View style={s.row}>
        <Chip c={c} on={type === 'expense'} label="Dépense" onPress={() => { setType('expense'); setCat(null); }} />
        <Chip c={c} on={type === 'income'} label="Revenu" onPress={() => { setType('income'); setCat(null); }} />
      </View>
      <TextInput style={input} keyboardType="decimal-pad" placeholder="Montant" placeholderTextColor={c.text3} value={amount} onChangeText={setAmount} accessibilityLabel="Montant" />
      <View style={s.row}>{accounts.map((a) => <Chip key={a.id} c={c} on={account === a.id} label={a.name} onPress={() => setAccount(a.id)} />)}</View>
      <View style={s.row}>{cats.filter((x) => x.kind === type).map((x) => <Chip key={x.id} c={c} on={cat === x.id} label={x.name} onPress={() => setCat(cat === x.id ? null : x.id)} />)}</View>
      <TextInput style={input} placeholder="Description" placeholderTextColor={c.text3} maxLength={300} value={desc} onChangeText={setDesc} accessibilityLabel="Description" />
      <Pressable disabled={busy} style={[s.button, { backgroundColor: c.accent, opacity: busy ? 0.6 : 1 }]} onPress={save}>
        <Text style={{ color: c.onAccent, fontWeight: '600' }}>Ajouter</Text>
      </Pressable>
      {msg && <Text style={{ color: msg.ok ? c.positive : c.negative }}>{msg.text}</Text>}
    </View>
  );
}
