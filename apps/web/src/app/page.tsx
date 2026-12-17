import { addDays, formatCAD, netWorth, prayerRate, todayIn, type Account, type EveningCheckin, type Transaction } from '@lifeos/core';
import { Nav } from '@/components/Nav';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Aperçu : uniquement des chiffres calculés à partir des données enregistrées. */
export default async function Overview() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const { data: profile } = await supabase.from('profiles').select('display_name, timezone').single();
  const today = todayIn(profile?.timezone ?? 'America/Toronto');
  const since = addDays(today, -29);

  const [{ data: checkins }, { data: accounts }, { data: txs }] = await Promise.all([
    supabase.from('checkins').select('date, fajr, dhuhr, asr, maghrib, isha, workout_done')
      .eq('kind', 'evening').gte('date', since).lte('date', today),
    supabase.from('accounts').select('id, type, opening_balance').eq('archived', false),
    supabase.from('transactions').select('account_id, to_account_id, type, amount, date'),
  ]);

  const prayers = prayerRate((checkins ?? []) as EveningCheckin[], today, 30);
  const hasAccounts = (accounts?.length ?? 0) > 0;
  const nw = hasAccounts ? netWorth(accounts as Account[], (txs ?? []) as Transaction[], today) : null;

  return (
    <div className="shell">
      <Nav current="/" />
      <main className="main">
        <h1>Bonjour{profile?.display_name ? `, ${profile.display_name}` : ''}</h1>
        <p className="muted">{new Date(`${today}T12:00:00`).toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' })} · {String(claims?.claims?.email ?? '')}</p>
        <section className="grid">
          <div className="card">
            <div className="label">Prières, 30 jours</div>
            {prayers.rate === null
              ? <p className="empty">Aucun bilan du soir enregistré.</p>
              : <div className="value">{Math.round(prayers.rate * 100)} %</div>}
            {prayers.rate !== null && <p className="empty">sur {prayers.daysWithData} jours saisis</p>}
          </div>
          <div className="card">
            <div className="label">Valeur nette</div>
            {nw === null ? <p className="empty">Aucun compte ajouté.</p> : <div className="value">{formatCAD(nw)}</div>}
          </div>
        </section>
        <form action="/auth/signout" method="post" style={{ marginTop: 32 }}>
          <button className="ghost" type="submit">Se déconnecter</button>
        </form>
      </main>
    </div>
  );
}
