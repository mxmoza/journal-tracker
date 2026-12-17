import Link from 'next/link';
import { Duplicates, FinanceNav, Notices, TxList, type DupGroup, type TxRow } from '@/components/Finance';
import { TxForm, type Cat } from '@/components/TxForm';
import { financeContext, monthLabel, monthParam, shiftMonth } from '@/lib/finance';
import { addTransaction, deleteTransaction, markNotDuplicate, updateTransaction } from '../actions';
import { readFlash } from '@/lib/flash';

export const dynamic = 'force-dynamic';

export default async function TransactionsPage({ searchParams }: {
  searchParams: Promise<{ month?: string; account?: string; edit?: string; dup?: string; n?: string }>;
}) {
  const sp = await searchParams;
  const flash = await readFlash(sp.n);
  if (sp.account && !/^[0-9a-f-]{36}$/i.test(sp.account)) sp.account = undefined;
  const { supabase, today } = await financeContext();
  const month = monthParam(sp.month, today);
  const from = `${month}-01`; const to = `${shiftMonth(month, 1)}-01`;
  let q = supabase.from('transactions').select('id, type, amount, date, description, source, account_id, to_account_id, category_id')
    .gte('date', from).lt('date', to).order('date', { ascending: false }).order('created_at', { ascending: false }).limit(1000);
  if (sp.account) q = q.or(`account_id.eq.${sp.account},to_account_id.eq.${sp.account}`);
  const [tx, acc, cat, dup] = await Promise.all([
    q, supabase.from('accounts').select('id, name, archived').order('name'), supabase.from('categories').select('id, name, kind').order('name'),
    supabase.rpc('possible_duplicates'),
  ]);
  const err = tx.error ?? acc.error ?? cat.error ?? dup.error;
  if (err) return <p className="notice err" role="alert">Impossible de charger les transactions : {err.message}.</p>;
  const accounts = acc.data ?? [];
  const accMap = new Map(accounts.map((a) => [a.id, a.name]));
  const catMap = new Map((cat.data ?? []).map((c) => [c.id, c.name]));
  const qs = (o: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ month, account: sp.account, ...o }).filter(([, v]) => v) as [string, string][]);
    return `/finance/transactions?${p}`;
  };
  const back = qs({});
  const editing = sp.edit ? (tx.data ?? []).find((t) => t.id === sp.edit) : undefined;
  const open = accounts.filter((a) => !a.archived);
  const groups = (dup.data ?? []) as DupGroup[];
  return (
    <>
      <div className="page-head"><h1>Transactions</h1><FinanceNav current="tx" /></div>
      <Notices {...flash} />
      <div className="grid">
        {(groups.length > 0 || sp.dup) && (
          <section className="card span-12" aria-labelledby="t-dup">
            <h2 id="t-dup">Doublons possibles</h2>
            <p className="faint" style={{ margin: 0, fontSize: 'var(--font-sm)' }}>Même compte, même date, même montant et même description.</p>
            <Duplicates groups={groups} accounts={accMap} actions={{ markNotDuplicate }} />
          </section>
        )}
        <section className="card span-8" aria-labelledby="t-list">
          <div className="card-head">
            <h2 id="t-list" style={{ textTransform: 'capitalize' }}>{monthLabel(month)}</h2>
            <div className="day-nav" style={{ marginTop: 0 }}>
              <Link href={qs({ month: shiftMonth(month, -1) })} aria-label="Mois précédent">‹</Link>
              {month < today.slice(0, 7) && <Link href={qs({ month: shiftMonth(month, 1) })} aria-label="Mois suivant">›</Link>}
            </div>
          </div>
          <form className="form-foot" method="get" action="/finance/transactions">
            <input type="hidden" name="month" value={month} />
            <label htmlFor="t-acc" className="muted">Compte</label>
            <select id="t-acc" name="account" defaultValue={sp.account ?? ''}>
              <option value="">Tous</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            <button type="submit">Filtrer</button>
          </form>
          <TxList rows={(tx.data ?? []) as TxRow[]} accounts={accMap} categories={catMap} back={back} actions={{ deleteTransaction }} />
        </section>
        <section className="card span-4" aria-labelledby="t-form">
          <h2 id="t-form">{editing ? 'Modifier' : 'Ajouter'}</h2>
          {editing ? (
            <>
              <TxForm key={editing.id} accounts={accounts} categories={(cat.data ?? []) as Cat[]} today={today} action={updateTransaction} back={back} submit="Enregistrer"
                initial={{ ...editing, amount: String(editing.amount) } as never} />
              <Link href={back} className="card-link">Annuler</Link>
            </>
          ) : <TxForm accounts={open} categories={(cat.data ?? []) as Cat[]} today={today} action={addTransaction} back={back} />}
        </section>
      </div>
    </>
  );
}
