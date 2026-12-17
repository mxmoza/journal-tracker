'use client';
import { useActionState, useMemo, useState } from 'react';
import { guessMapping, mapCsv, parseCsv, type CsvMapping } from '@lifeos/core';
import type { ImportState } from '@/app/(app)/finance/actions';
import { money, shortDate } from '@/lib/format';
import type { Opt } from './TxForm';

/** Import d'un relevé CSV : on devine les colonnes, tu confirmes, on montre l'aperçu avant d'écrire. */
export function CsvImport({ accounts, today, action }: {
  accounts: Opt[]; today: string; action: (s: ImportState, f: FormData) => Promise<ImportState>;
}) {
  const [state, submit, pending] = useActionState(action, { ok: false, message: null });
  const [rows, setRows] = useState<string[][] | null>(null);
  const [mapping, setMapping] = useState<CsvMapping | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const result = useMemo(() => (rows && mapping ? mapCsv(rows, mapping, today) : null), [rows, mapping, today]);

  async function onFile(file: File | undefined) {
    setFileError(null); setRows(null); setMapping(null);
    if (!file) return;
    if (file.size > 2_000_000) return setFileError('Fichier trop gros (2 Mo maximum).');
    const r = parseCsv(await file.text());
    if (r.length < 1) return setFileError('Le fichier est vide.');
    setRows(r); setMapping(guessMapping(r));
  }
  if (accounts.length === 0) return <p className="empty">Ajoute d’abord le compte qui correspond au relevé.</p>;
  const cols = rows ? Math.max(...rows.slice(0, 5).map((r) => r.length)) : 0;
  const header = rows && mapping?.hasHeader ? rows[0]! : Array.from({ length: cols }, (_, i) => `Colonne ${i + 1}`);
  const colSelect = (label: string, key: 'date' | 'description' | 'amount' | 'debit' | 'credit', optional: boolean) => (
    <div className="field"><label htmlFor={`m-${key}`}>{label}</label>
      <select id={`m-${key}`} value={mapping![key] ?? ''} onChange={(e) => setMapping({ ...mapping!, [key]: e.target.value === '' ? null : Number(e.target.value) })}>
        {optional && <option value="">Aucune</option>}
        {header.map((h, i) => <option key={i} value={i}>{h || `Colonne ${i + 1}`}</option>)}
      </select></div>
  );
  const twoCols = mapping?.amount === null;
  return (
    <form action={submit} className="stack-lg" aria-label="Importer un relevé">
      <div className="row2">
        <div className="field"><label htmlFor="csv-file">Relevé (.csv)</label>
          <input id="csv-file" type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} />
          <span className="hint">Exporté depuis le site de ta banque. Le fichier est lu dans ton navigateur.</span></div>
        <div className="field"><label htmlFor="csv-acc">Compte</label>
          <select id="csv-acc" name="account_id" required defaultValue={accounts[0]!.id}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
      </div>
      {fileError && <p className="notice err" role="alert">{fileError}</p>}
      {rows && mapping && result && (
        <>
          <fieldset className="card" style={{ margin: 0 }}>
            <legend className="sub-head">Colonnes</legend>
            <label className="check"><input type="checkbox" checked={mapping.hasHeader} onChange={(e) => setMapping({ ...mapping, hasHeader: e.target.checked })} />La première ligne est un en-tête</label>
            <div className="row3">
              {colSelect('Date', 'date', false)}
              <div className="field"><label htmlFor="m-fmt">Format de date</label>
                <select id="m-fmt" value={mapping.dateFormat} onChange={(e) => setMapping({ ...mapping, dateFormat: e.target.value as CsvMapping['dateFormat'] })}>
                  <option value="ymd">AAAA-MM-JJ</option><option value="dmy">JJ/MM/AAAA</option><option value="mdy">MM/JJ/AAAA</option></select></div>
              {colSelect('Description', 'description', true)}
            </div>
            {mapping.ambiguousDate && <p className="warn" style={{ margin: 0, fontSize: 'var(--font-sm)' }}>Les dates peuvent se lire JJ/MM ou MM/JJ. Vérifie le format avec l’aperçu ci-dessous.</p>}
            <label className="check"><input type="checkbox" checked={twoCols} onChange={(e) => setMapping(e.target.checked
              ? { ...mapping, amount: null, debit: mapping.debit ?? 2, credit: mapping.credit ?? 3 }
              : { ...mapping, amount: mapping.amount ?? 2, debit: null, credit: null })} />Deux colonnes : retrait et dépôt</label>
            <div className="row3">
              {twoCols ? <>{colSelect('Retrait', 'debit', true)}{colSelect('Dépôt', 'credit', true)}</> : colSelect('Montant', 'amount', false)}
            </div>
            <label className="check"><input type="checkbox" checked={mapping.invert} onChange={(e) => setMapping({ ...mapping, invert: e.target.checked })} />Inverser les signes (achats en positif sur le relevé)</label>
          </fieldset>

          <div>
            <p className="sub-head">Aperçu : {result.rows.length} ligne{result.rows.length > 1 ? 's' : ''} prête{result.rows.length > 1 ? 's' : ''}{result.errors.length ? `, ${result.errors.length} écartée${result.errors.length > 1 ? 's' : ''}` : ''}</p>
            <ul className="rows">
              {result.rows.slice(0, 8).map((r) => (
                <li key={r.line}><span>{shortDate(r.date)} · {r.description ?? <span className="faint">Sans description</span>}</span>
                  <span className={`num ${r.amount_cents < 0 ? '' : 'pos'}`}>{r.amount_cents < 0 ? '−' : '+'}{money(Math.abs(r.amount_cents))}</span></li>
              ))}
            </ul>
            {result.rows.length > 8 && <p className="faint">… et {result.rows.length - 8} autres.</p>}
            {result.errors.slice(0, 5).map((e) => <p key={e.line} className="warn" style={{ margin: 0, fontSize: 'var(--font-sm)' }}>Ligne {e.line} : {e.message}</p>)}
          </div>
          <input type="hidden" name="rows" value={JSON.stringify(rows)} />
          <input type="hidden" name="mapping" value={JSON.stringify(mapping)} />
          <div className="form-foot">
            <button className="primary" type="submit" disabled={pending || result.rows.length === 0}>{pending ? 'Import…' : `Importer ${result.rows.length} ligne${result.rows.length > 1 ? 's' : ''}`}</button>
            <span className="faint">Les lignes déjà importées sont ignorées.</span>
          </div>
        </>
      )}
      {state.message && <p className={`notice ${state.ok ? 'ok' : 'err'}`} role={state.ok ? 'status' : 'alert'}>{state.message}</p>}
    </form>
  );
}
