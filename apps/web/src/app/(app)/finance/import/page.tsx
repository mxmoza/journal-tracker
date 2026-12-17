import { CsvImport } from '@/components/CsvImport';
import { FinanceNav } from '@/components/Finance';
import { financeContext } from '@/lib/finance';
import { importCsv } from '../actions';

export const dynamic = 'force-dynamic';

export default async function ImportPage() {
  const { supabase, today } = await financeContext();
  const { data, error } = await supabase.from('accounts').select('id, name').eq('archived', false).order('name');
  if (error) return <p className="notice err" role="alert">Impossible de charger tes comptes : {error.message}.</p>;
  return (
    <>
      <div className="page-head"><h1>Importer un relevé</h1><FinanceNav current="import" /></div>
      <section className="card" aria-label="Import CSV">
        <p className="muted" style={{ margin: 0, fontSize: 'var(--font-sm)' }}>
          Exporte tes transactions en CSV depuis ton site bancaire, puis choisis le fichier. Tu vérifies les colonnes et l’aperçu avant que rien ne soit enregistré.
          Réimporter le même relevé n’ajoute rien en double.
        </p>
        <CsvImport accounts={data ?? []} today={today} action={importCsv} />
      </section>
    </>
  );
}
