'use client';
import { useState } from 'react';

export interface Opt { id: string; name: string }
export interface Cat { id: string; name: string; kind: 'income' | 'expense' }
export interface TxValues { id?: string; type: 'income' | 'expense' | 'transfer'; account_id: string; to_account_id: string | null; category_id: string | null; amount: string; date: string; description: string | null }

const TYPES = { expense: 'Dépense', income: 'Revenu', transfer: 'Transfert' } as const;

/** Saisie manuelle : les champs suivent le type (catégorie ou compte de destination). */
export function TxForm({ accounts, categories, today, action, back, initial, submit = 'Ajouter' }: {
  accounts: Opt[]; categories: Cat[]; today: string; action: (f: FormData) => Promise<void>; back: string;
  initial?: TxValues; submit?: string;
}) {
  const [type, setType] = useState<TxValues['type']>(initial?.type ?? 'expense');
  if (accounts.length === 0) return <p className="empty">Ajoute d’abord un compte pour saisir une transaction.</p>;
  const cats = categories.filter((c) => c.kind === type);
  const p = initial?.id ?? 'new';
  return (
    <form action={action} className="stack-lg" style={{ gap: 'var(--space-3)' }} aria-label={initial?.id ? 'Modifier la transaction' : 'Nouvelle transaction'}>
      <input type="hidden" name="back" value={back} />
      {initial?.id && <input type="hidden" name="id" value={initial.id} />}
      <div className="segmented" role="radiogroup" aria-label="Type">
        {(Object.keys(TYPES) as TxValues['type'][]).map((t) => (
          <label key={t}><input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} /><span>{TYPES[t]}</span></label>
        ))}
      </div>
      <div className="row3">
        <div className="field"><label htmlFor={`${p}-amount`}>Montant ($)</label>
          <input id={`${p}-amount`} name="amount" inputMode="decimal" required defaultValue={initial?.amount} placeholder="0,00" /></div>
        <div className="field"><label htmlFor={`${p}-date`}>Date</label>
          <input id={`${p}-date`} name="date" type="date" max={today} required defaultValue={initial?.date ?? today} /></div>
        <div className="field"><label htmlFor={`${p}-acc`}>{type === 'transfer' ? 'Depuis' : 'Compte'}</label>
          <select id={`${p}-acc`} name="account_id" required defaultValue={initial?.account_id ?? accounts[0]!.id}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
      </div>
      <div className="row2">
        {type === 'transfer' ? (
          <div className="field"><label htmlFor={`${p}-to`}>Vers</label>
            <select id={`${p}-to`} name="to_account_id" required defaultValue={initial?.to_account_id ?? ''}>
              <option value="">Choisir…</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
        ) : (
          <div className="field"><label htmlFor={`${p}-cat`}>Catégorie</label>
            <select id={`${p}-cat`} name="category_id" defaultValue={initial?.category_id ?? ''}>
              <option value="">Sans catégorie</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        )}
        <div className="field"><label htmlFor={`${p}-desc`}>Description</label>
          <input id={`${p}-desc`} name="description" maxLength={300} defaultValue={initial?.description ?? ''} /></div>
      </div>
      <div><button className="primary" type="submit">{submit}</button></div>
    </form>
  );
}
