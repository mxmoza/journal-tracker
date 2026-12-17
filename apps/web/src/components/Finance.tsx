import Link from 'next/link';
import { ACCOUNT_TYPES, FREQUENCY_LABEL, accountTypeLabel, type FinanceModel, type MonthPoint } from '@lifeos/core';
import { money, pct, shortDate } from '@/lib/format';
import { monthLabel } from '@/lib/finance';

type FA = (f: FormData) => Promise<void>;
const Back = ({ to }: { to: string }) => <input type="hidden" name="back" value={to} />;

export function FinanceNav({ current }: { current: 'home' | 'tx' | 'import' | 'plan' | 'reports' }) {
  const links = [['home', '/finance', 'Résumé'], ['tx', '/finance/transactions', 'Transactions'], ['import', '/finance/import', 'Importer'],
    ['plan', '/finance/plan', 'Budgets et objectifs'], ['reports', '/finance/reports', 'Rapports']] as const;
  return (
    <nav className="head-links" aria-label="Finances">
      {links.map(([k, href, l]) => <Link key={k} href={href} aria-current={k === current ? 'page' : undefined}>{l}</Link>)}
    </nav>
  );
}

export function Notices({ saved, error }: { saved?: string; error?: string }) {
  return <>{saved && <p className="notice ok" role="status">{saved}</p>}{error && <p className="notice err" role="alert">{error}</p>}</>;
}

const signed = (c: number) => (c < 0 ? `−${money(-c)}` : money(c));

/** Résumé : tout vient de finance_summary ; un bloc sans donnée affiche un état vide, jamais un zéro inventé. */
export function FinanceOverview({ m, monthName, actions, extra }: {
  m: FinanceModel; monthName: string; actions: { addAccount: FA; setAccountArchived: FA }; extra?: React.ReactNode;
}) {
  return (
    <div className="grid">
      <article className="card span-4" aria-labelledby="f-net">
        <h2 id="f-net">Valeur nette</h2>
        {m.netWorth === null ? <p className="empty">Ajoute un compte pour la calculer.</p> : (
          <>
            <div className={`value${m.netWorth < 0 ? ' neg' : ''}`}>{signed(m.netWorth)}</div>
            <div className="sub">Actifs {money(m.assets ?? 0)} · Dettes {money(m.liabilities ?? 0)}</div>
          </>
        )}
      </article>
      <article className="card span-4" aria-labelledby="f-month">
        <h2 id="f-month" style={{ textTransform: 'capitalize' }}>{monthName}</h2>
        {m.month.txCount === 0 ? <p className="empty">Aucune transaction ce mois-ci.</p> : (
          <>
            <div className={`value${m.month.net < 0 ? ' neg' : ''}`}>{signed(m.month.net)}</div>
            <div className="sub">Entrées <span className="pos">{money(m.month.income)}</span> · Sorties {money(m.month.expense)}</div>
            {m.month.savingsRate !== null && <div className="sub">Taux d’épargne {pct(m.month.savingsRate)}</div>}
          </>
        )}
        <Link className="card-link" href="/finance/transactions">Voir les transactions</Link>
      </article>
      <article className="card span-4" aria-labelledby="f-up">
        <h2 id="f-up">À venir, 30 jours</h2>
        {m.upcoming.length === 0 ? <p className="empty">Aucune récurrence prévue.</p> : (
          <ul className="rows">{m.upcoming.slice(0, 5).map((u) => (
            <li key={`${u.id}-${u.next_date}`}><span>{shortDate(u.next_date)} · {u.description ?? FREQUENCY_LABEL[u.frequency]}</span>
              <span className={`num${u.type === 'income' ? ' pos' : ''}`}>{u.type === 'income' ? '+' : '−'}{money(u.amount_cents)}</span></li>
          ))}</ul>
        )}
        <Link className="card-link" href="/finance/plan#recurring">Gérer les récurrences</Link>
      </article>

      {m.duplicates > 0 && (
        <p className="notice span-12 warn" role="status">
          {m.duplicates} groupe{m.duplicates > 1 ? 's' : ''} de doublons possibles. <Link href="/finance/transactions?dup=1">Vérifier</Link>
        </p>
      )}

      <section className="card span-6" aria-labelledby="f-acc">
        <h2 id="f-acc">Comptes</h2>
        {m.accounts.length === 0 ? <p className="empty">Aucun compte pour l’instant.</p> : (
          <ul className="rows">{m.accounts.map((a) => (
            <li key={a.id}>
              <span>{a.name} <span className="faint">· {accountTypeLabel(a.type)}{a.institution ? ` · ${a.institution}` : ''}{a.source === 'sync' ? ' · synchronisé' : ''}</span></span>
              <span className="form-foot">
                <span className="num">{a.liability ? `${money(a.balance_cents)} dû` : signed(a.balance_cents)}</span>
                <form action={actions.setAccountArchived}><Back to="/finance" /><input type="hidden" name="id" value={a.id} /><input type="hidden" name="archived" value="true" />
                  <button className="link" type="submit" aria-label={`Archiver ${a.name}`}>Archiver</button></form>
              </span>
            </li>
          ))}</ul>
        )}
        {m.archived.length > 0 && (
          <details><summary className="faint">Comptes archivés ({m.archived.length})</summary>
            <ul className="rows">{m.archived.map((a) => (
              <li key={a.id} className="faint"><span>{a.name}</span>
                <form action={actions.setAccountArchived}><Back to="/finance" /><input type="hidden" name="id" value={a.id} /><input type="hidden" name="archived" value="false" />
                  <button className="link" type="submit">Réactiver</button></form></li>
            ))}</ul></details>
        )}
        <form action={actions.addAccount} className="inline-form" aria-label="Ajouter un compte">
          <Back to="/finance" />
          <div className="row2">
            <div className="field"><label htmlFor="a-name">Nouveau compte</label><input id="a-name" name="name" maxLength={80} required placeholder="Compte chèques" /></div>
            <div className="field"><label htmlFor="a-type">Type</label>
              <select id="a-type" name="type" defaultValue="chequing">{ACCOUNT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></div>
          </div>
          <div className="row2">
            <div className="field"><label htmlFor="a-open">Solde de départ ($)</label><input id="a-open" name="opening_balance" inputMode="decimal" placeholder="0,00" />
              <span className="hint">Pour une carte ou un prêt : le montant dû.</span></div>
            <div className="field"><label htmlFor="a-inst">Institution</label><input id="a-inst" name="institution" maxLength={80} placeholder="Desjardins, RBC…" /></div>
          </div>
          <div><button className="primary" type="submit">Ajouter le compte</button></div>
        </form>
      </section>

      <section className="card span-6" aria-labelledby="f-new">
        <h2 id="f-new">Nouvelle transaction</h2>
        {extra}
      </section>

      <section className="card span-6" aria-labelledby="f-bud">
        <h2 id="f-bud">Budgets du mois</h2>
        {m.budgets.length === 0 ? <p className="empty">Aucun budget ce mois-ci.</p> : <BudgetBars budgets={m.budgets} />}
        <Link className="card-link" href="/finance/plan">Gérer les budgets</Link>
      </section>
      <section className="card span-6" aria-labelledby="f-goal">
        <h2 id="f-goal">Objectifs et dettes</h2>
        {m.goals.length === 0 && m.debts.length === 0 ? <p className="empty">Aucun objectif d’épargne ni dette suivie.</p> : (
          <ul className="rows">
            {m.goals.map((g) => (
              <li key={g.id}><span>{g.name}</span>
                <span className="num">{g.current_cents === null ? <span className="faint">relie un compte pour suivre</span> : `${money(g.current_cents)} / ${money(g.target_cents)} · ${pct(g.progress ?? 0)}`}</span></li>
            ))}
            {m.debts.map((d) => (
              <li key={d.id}><span>{d.name}{d.interest_rate !== null ? <span className="faint"> · {Number(d.interest_rate)} %</span> : null}</span>
                <span className="num">{money(d.owed_cents)} dû{d.linked ? '' : <span className="faint"> (saisi)</span>}</span></li>
            ))}
          </ul>
        )}
        <Link className="card-link" href="/finance/plan#goals">Gérer</Link>
      </section>

      <BankSyncCard connections={m.connections} />
    </div>
  );
}

export function BudgetBars({ budgets }: { budgets: FinanceModel['budgets'] }) {
  return (
    <ul className="rows">{budgets.map((b) => (
      <li key={b.id} style={{ display: 'grid', gap: 6 }}>
        <span className="card-head"><span>{b.name}</span>
          <span className={`num${b.over ? ' neg' : ''}`}>{money(b.spent_cents)} / {money(b.limit_cents)}</span></span>
        <span className="bar" aria-hidden="true"><span className={b.over ? 'over' : undefined} style={{ width: `${Math.min(100, Math.round((b.ratio ?? 0) * 100))}%` }} /></span>
        <span className="faint" style={{ fontSize: 'var(--font-xs)' }}>{b.over ? `Dépassé de ${money(-b.remaining)}` : `Reste ${money(b.remaining)}`}</span>
      </li>
    ))}</ul>
  );
}

/** Synchro bancaire : préparée côté base et serveur, pas branchée. On le dit clairement. */
export function BankSyncCard({ connections }: { connections: FinanceModel['connections'] }) {
  return (
    <section className="card span-12" aria-labelledby="f-sync">
      <div className="card-head"><h2 id="f-sync">Synchronisation bancaire</h2><span className="tag">Pas encore branchée</span></div>
      {connections.length > 0 ? (
        <ul className="rows">{connections.map((c) => <li key={c.id}><span>{c.institution_name ?? c.provider}</span><span className="faint">{c.status}</span></li>)}</ul>
      ) : (
        <p className="muted" style={{ margin: 0, fontSize: 'var(--font-sm)' }}>
          Pour relier Desjardins, RBC, TD, BMO, Banque Nationale ou Tangerine, il faut un compte chez un agrégateur (Flinks ou Plaid) et ses clés.
          Tes identifiants bancaires ne passent jamais par LIFE OS : tu te connectes chez l’agrégateur, qui ne nous renvoie qu’un jeton gardé chiffré.
          D’ici là, l’import CSV et la saisie manuelle fonctionnent.
        </p>
      )}
    </section>
  );
}

export interface TxRow {
  id: string; type: 'income' | 'expense' | 'transfer'; amount: number | string; date: string; description: string | null; source: string;
  account_id: string; to_account_id: string | null; category_id: string | null;
}
export function TxList({ rows, accounts, categories, back, actions }: {
  rows: TxRow[]; accounts: Map<string, string>; categories: Map<string, string>; back: string; actions: { deleteTransaction: FA };
}) {
  if (rows.length === 0) return <p className="empty">Aucune transaction pour cette période.</p>;
  return (
    <ul className="rows">{rows.map((t) => {
      const cents = Math.round(Number(t.amount) * 100);
      const label = t.type === 'transfer' ? `${accounts.get(t.account_id) ?? '?'} → ${accounts.get(t.to_account_id ?? '') ?? '?'}`
        : `${categories.get(t.category_id ?? '') ?? 'Sans catégorie'} · ${accounts.get(t.account_id) ?? '?'}`;
      return (
        <li key={t.id}>
          <span>{shortDate(t.date)} · {t.description ?? <span className="faint">Sans description</span>}<br />
            <span className="faint">{label}{t.source !== 'manual' ? ` · ${t.source === 'recurring' ? 'récurrence' : 'synchro'}` : ''}</span></span>
          <span className="form-foot">
            <span className={`num${t.type === 'income' ? ' pos' : ''}`}>{t.type === 'income' ? '+' : t.type === 'expense' ? '−' : ''}{money(cents)}</span>
            <Link href={`${back}${back.includes('?') ? '&' : '?'}edit=${t.id}`} aria-label="Modifier">Modifier</Link>
            <form action={actions.deleteTransaction}><Back to={back} /><input type="hidden" name="id" value={t.id} />
              <button className="link" type="submit">Supprimer</button></form>
          </span>
        </li>
      );
    })}</ul>
  );
}

export interface DupGroup { date: string; amount: number; type: string; description: string | null; account_id: string; ids: string[] }
export function Duplicates({ groups, accounts, actions }: { groups: DupGroup[]; accounts: Map<string, string>; actions: { markNotDuplicate: FA } }) {
  if (groups.length === 0) return <p className="empty">Aucun doublon possible.</p>;
  return (
    <ul className="rows">{groups.map((g) => (
      <li key={g.ids.join()}>
        <span>{shortDate(g.date)} · {g.description ?? 'Sans description'} · {money(Math.round(Number(g.amount) * 100))}<br />
          <span className="faint">{g.ids.length} fois sur {accounts.get(g.account_id) ?? '?'}. Supprime le surplus dans la liste, ou :</span></span>
        <form action={actions.markNotDuplicate}><Back to="/finance/transactions?dup=1" /><input type="hidden" name="ids" value={g.ids.join(',')} />
          <button className="link" type="submit">Ce ne sont pas des doublons</button></form>
      </li>
    ))}</ul>
  );
}

/** Rapports : barres entrées/sorties par mois ; un mois sans données est marqué comme tel. */
export function MonthsChart({ points }: { points: MonthPoint[] }) {
  const withData = points.filter((p) => p.has_data);
  if (withData.length === 0) return <p className="empty">Pas encore de transactions sur cette période.</p>;
  const max = Math.max(...withData.flatMap((p) => [p.income_cents, p.expense_cents]), 1);
  return (
    <table className="months-table">
      <caption className="sr-only">Entrées et sorties par mois</caption>
      <thead><tr><th scope="col">Mois</th><th scope="col">Entrées</th><th scope="col">Sorties</th><th scope="col">Solde</th></tr></thead>
      <tbody>{points.map((p) => (
        <tr key={p.month}>
          <th scope="row" style={{ textTransform: 'capitalize' }}>{monthLabel(p.month)}</th>
          {p.has_data ? (
            <>
              <td><span className="hbar in" style={{ width: `${(p.income_cents / max) * 100}%` }} /><span className="num">{money(p.income_cents)}</span></td>
              <td><span className="hbar" style={{ width: `${(p.expense_cents / max) * 100}%` }} /><span className="num">{money(p.expense_cents)}</span></td>
              <td className={`num${p.income_cents - p.expense_cents < 0 ? ' neg' : ' pos'}`}>{signed(p.income_cents - p.expense_cents)}</td>
            </>
          ) : <td colSpan={3} className="faint">Aucune donnée</td>}
        </tr>
      ))}</tbody>
    </table>
  );
}
