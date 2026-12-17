import { FREQUENCY_LABEL, financeModel, type FinanceSummaryRaw } from '@lifeos/core';
import { BudgetBars, FinanceNav, Notices } from '@/components/Finance';
import { money, shortDate } from '@/lib/format';
import { financeContext, monthLabel, shiftMonth } from '@/lib/finance';
import { readFlash } from '@/lib/flash';
import {
  addCategory, addDebt, addGoal, addRecurring, copyBudgets, deleteRow, restoreCategories, saveBudget, setRecurringActive,
} from '../actions';

export const dynamic = 'force-dynamic';
type FA = (f: FormData) => Promise<void>;
const B = '/finance/plan';

function Del({ kind, id, label, action }: { kind: string; id: string; label: string; action: FA }) {
  return (
    <form action={action}><input type="hidden" name="back" value={B} /><input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} />
      <button className="link" type="submit" aria-label={`Supprimer ${label}`}>Supprimer</button></form>
  );
}

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ n?: string }> }) {
  const { saved, error } = await readFlash((await searchParams).n);
  const { supabase, today } = await financeContext();
  const month = today.slice(0, 7);
  const [s, acc, cat, rr] = await Promise.all([
    supabase.rpc('finance_summary', { p_today: today, p_month: `${month}-01` }),
    supabase.from('accounts').select('id, name').eq('archived', false).order('name'),
    supabase.from('categories').select('id, name, kind').order('kind').order('name'),
    supabase.from('recurring_rules').select('id, type, amount, description, frequency, next_date, active, account_id').order('next_date'),
  ]);
  const err = s.error ?? acc.error ?? cat.error ?? rr.error;
  if (err) return <p className="notice err" role="alert">Impossible de charger tes plans : {err.message}.</p>;
  const m = financeModel(s.data as FinanceSummaryRaw);
  const accounts = acc.data ?? [];
  const cats = cat.data ?? [];
  const expenseCats = cats.filter((c) => c.kind === 'expense');
  const accOpts = <><option value="">Aucun</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</>;
  return (
    <>
      <div className="page-head"><h1>Budgets et objectifs</h1><FinanceNav current="plan" /></div>
      <Notices saved={saved} error={error} />
      <div className="grid">
        <section className="card span-6" aria-labelledby="p-bud">
          <h2 id="p-bud" style={{ textTransform: 'capitalize' }}>Budgets · {monthLabel(month)}</h2>
          {m.budgets.length === 0 ? <p className="empty">Aucun budget ce mois-ci.</p> : <BudgetBars budgets={m.budgets} />}
          {m.budgets.length > 0 && (
            <ul className="rows">{m.budgets.map((b) => <li key={b.id}><span className="faint">{b.name}</span><Del kind="budget" id={b.id} label={`le budget ${b.name}`} action={deleteRow} /></li>)}</ul>
          )}
          <form action={saveBudget} className="inline-form" aria-label="Fixer un budget">
            <input type="hidden" name="back" value={B} /><input type="hidden" name="month" value={month} />
            <div className="row2">
              <div className="field"><label htmlFor="b-cat">Catégorie</label>
                <select id="b-cat" name="category_id" required>{expenseCats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
              <div className="field"><label htmlFor="b-amt">Limite du mois ($)</label><input id="b-amt" name="amount" inputMode="decimal" required /></div>
            </div>
            <div className="form-foot"><button className="primary" type="submit">Enregistrer</button></div>
          </form>
          <form action={copyBudgets}><input type="hidden" name="back" value={B} /><input type="hidden" name="from" value={shiftMonth(month, -1)} /><input type="hidden" name="to" value={month} />
            <button className="link" type="submit">Copier les budgets du mois précédent</button></form>
        </section>

        <section className="card span-6" aria-labelledby="goals">
          <h2 id="goals">Objectifs d’épargne</h2>
          {m.goals.length === 0 ? <p className="empty">Aucun objectif.</p> : (
            <ul className="rows">{m.goals.map((g) => (
              <li key={g.id} style={{ display: 'grid', gap: 6 }}>
                <span className="card-head"><span>{g.name}{g.target_date ? <span className="faint"> · d’ici le {shortDate(g.target_date)}</span> : null}</span>
                  <Del kind="goal" id={g.id} label={g.name} action={deleteRow} /></span>
                {g.current_cents === null ? <span className="faint">Objectif {money(g.target_cents)}. Relie un compte pour suivre l’avancement.</span> : (
                  <><span className="bar" aria-hidden="true"><span style={{ width: `${Math.round((g.progress ?? 0) * 100)}%` }} /></span>
                    <span className="faint num">{money(g.current_cents)} sur {money(g.target_cents)}</span></>
                )}
              </li>
            ))}</ul>
          )}
          <form action={addGoal} className="inline-form" aria-label="Ajouter un objectif">
            <input type="hidden" name="back" value={B} />
            <div className="row2">
              <div className="field"><label htmlFor="g-name">Nom</label><input id="g-name" name="name" maxLength={80} required placeholder="Fonds d’urgence" /></div>
              <div className="field"><label htmlFor="g-amt">Montant visé ($)</label><input id="g-amt" name="target_amount" inputMode="decimal" required /></div>
            </div>
            <div className="row2">
              <div className="field"><label htmlFor="g-acc">Compte d’épargne lié</label><select id="g-acc" name="account_id">{accOpts}</select>
                <span className="hint">Le solde de ce compte sert d’avancement.</span></div>
              <div className="field"><label htmlFor="g-date">Échéance</label><input id="g-date" name="target_date" type="date" /></div>
            </div>
            <div><button className="primary" type="submit">Ajouter</button></div>
          </form>
        </section>

        <section className="card span-6" aria-labelledby="p-debt">
          <h2 id="p-debt">Dettes</h2>
          {m.debts.length === 0 ? <p className="empty">Aucune dette suivie.</p> : (
            <ul className="rows">{m.debts.map((d) => (
              <li key={d.id}><span>{d.name}<br /><span className="faint">
                {d.interest_rate !== null ? `${Number(d.interest_rate)} % · ` : ''}{d.min_payment_cents !== null ? `minimum ${money(d.min_payment_cents)} · ` : ''}{d.linked ? 'solde du compte lié' : 'montant saisi'}</span></span>
                <span className="form-foot"><span className="num">{money(d.owed_cents)}</span><Del kind="debt" id={d.id} label={d.name} action={deleteRow} /></span></li>
            ))}</ul>
          )}
          <form action={addDebt} className="inline-form" aria-label="Ajouter une dette">
            <input type="hidden" name="back" value={B} />
            <div className="row2">
              <div className="field"><label htmlFor="d-name">Nom</label><input id="d-name" name="name" maxLength={80} required placeholder="Prêt auto" /></div>
              <div className="field"><label htmlFor="d-acc">Compte lié</label><select id="d-acc" name="account_id">{accOpts}</select>
                <span className="hint">Une carte ou un prêt suivi comme compte.</span></div>
            </div>
            <div className="row3">
              <div className="field"><label htmlFor="d-p">Montant de départ ($)</label><input id="d-p" name="principal" inputMode="decimal" /></div>
              <div className="field"><label htmlFor="d-r">Taux (%)</label><input id="d-r" name="interest_rate" inputMode="decimal" /></div>
              <div className="field"><label htmlFor="d-m">Paiement min. ($)</label><input id="d-m" name="min_payment" inputMode="decimal" /></div>
            </div>
            <div><button className="primary" type="submit">Ajouter</button></div>
          </form>
        </section>

        <section className="card span-6" aria-labelledby="recurring">
          <h2 id="recurring">Récurrences</h2>
          {(rr.data ?? []).length === 0 ? <p className="empty">Aucune récurrence. Loyer, paie, abonnements : ajoute-les ici.</p> : (
            <ul className="rows">{(rr.data ?? []).map((r) => (
              <li key={r.id} className={r.active ? undefined : 'faint'}>
                <span>{r.description ?? (r.type === 'income' ? 'Revenu' : 'Dépense')}<br />
                  <span className="faint">{FREQUENCY_LABEL[r.frequency as keyof typeof FREQUENCY_LABEL]} · prochaine le {shortDate(r.next_date)}</span></span>
                <span className="form-foot"><span className={`num${r.type === 'income' ? ' pos' : ''}`}>{r.type === 'income' ? '+' : '−'}{money(Math.round(Number(r.amount) * 100))}</span>
                  <form action={setRecurringActive}><input type="hidden" name="back" value={B} /><input type="hidden" name="id" value={r.id} /><input type="hidden" name="active" value={String(!r.active)} />
                    <button className="link" type="submit">{r.active ? 'Pause' : 'Reprendre'}</button></form></span>
              </li>
            ))}</ul>
          )}
          {accounts.length === 0 ? <p className="empty">Ajoute un compte pour créer une récurrence.</p> : (
            <form action={addRecurring} className="inline-form" aria-label="Ajouter une récurrence">
              <input type="hidden" name="back" value={B} />
              <div className="row3">
                <div className="field"><label htmlFor="r-type">Type</label><select id="r-type" name="type"><option value="expense">Dépense</option><option value="income">Revenu</option></select></div>
                <div className="field"><label htmlFor="r-amt">Montant ($)</label><input id="r-amt" name="amount" inputMode="decimal" required /></div>
                <div className="field"><label htmlFor="r-freq">Fréquence</label>
                  <select id="r-freq" name="frequency" defaultValue="monthly">{Object.entries(FREQUENCY_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
              </div>
              <div className="row3">
                <div className="field"><label htmlFor="r-desc">Description</label><input id="r-desc" name="description" maxLength={300} placeholder="Loyer" /></div>
                <div className="field"><label htmlFor="r-acc">Compte</label><select id="r-acc" name="account_id" required>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
                <div className="field"><label htmlFor="r-next">Prochaine date</label><input id="r-next" name="next_date" type="date" required defaultValue={today} /></div>
              </div>
              <div className="field"><label htmlFor="r-cat">Catégorie</label>
                <select id="r-cat" name="category_id"><option value="">Sans catégorie</option>
                  <optgroup label="Dépenses">{expenseCats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
                  <optgroup label="Revenus">{cats.filter((c) => c.kind === 'income').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup></select>
                <span className="hint">Elle doit correspondre au type choisi.</span></div>
              <div><button className="primary" type="submit">Ajouter</button></div>
            </form>
          )}
        </section>

        <section className="card span-12" aria-labelledby="p-cat">
          <h2 id="p-cat">Catégories</h2>
          <div className="row2">
            {(['expense', 'income'] as const).map((k) => (
              <div key={k}><p className="sub-head">{k === 'expense' ? 'Dépenses' : 'Revenus'}</p>
                <ul className="rows">{cats.filter((c) => c.kind === k).map((c) => <li key={c.id}><span>{c.name}</span><Del kind="category" id={c.id} label={c.name} action={deleteRow} /></li>)}</ul></div>
            ))}
          </div>
          <form action={addCategory} className="inline-form" aria-label="Ajouter une catégorie">
            <input type="hidden" name="back" value={B} />
            <div className="row2">
              <div className="field"><label htmlFor="c-name">Nouvelle catégorie</label><input id="c-name" name="name" maxLength={60} required /></div>
              <div className="field"><label htmlFor="c-kind">Type</label><select id="c-kind" name="kind"><option value="expense">Dépense</option><option value="income">Revenu</option></select></div>
            </div>
            <div className="form-foot"><button className="primary" type="submit">Ajouter</button></div>
          </form>
          <form action={restoreCategories}><input type="hidden" name="back" value={B} /><button className="link" type="submit">Remettre les catégories par défaut</button></form>
        </section>
      </div>
    </>
  );
}
