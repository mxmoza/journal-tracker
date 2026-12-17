import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { financeModel, type FinanceSummaryRaw } from '@lifeos/core';
import { FinanceOverview, MonthsChart, TxList } from '@/components/Finance';
import { TxForm } from '@/components/TxForm';
import { CsvImport } from '@/components/CsvImport';

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, ' ');
const fa = async () => {};
const empty: FinanceSummaryRaw = {
  today: '2026-12-17', month: '2026-12-01', accounts: [], net_worth_cents: null, income_cents: 0, expense_cents: 0, tx_count: 0,
  by_category: [], budgets: [], goals: [], debts: [], upcoming: [], duplicates: 0, connections: [],
};

describe('résumé finances', () => {
  it('vide : aucun chiffre inventé, synchro marquée comme pas branchée', () => {
    const t = text(renderToStaticMarkup(<FinanceOverview m={financeModel(empty)} monthName="décembre 2026" actions={{ addAccount: fa, setAccountArchived: fa }} />));
    expect(t).toContain('Ajoute un compte pour la calculer');
    expect(t).toContain('Aucune transaction ce mois-ci');
    expect(t).toContain('Pas encore branchée');
    expect(t).not.toMatch(/\d+,\d{2}\s?\$/);
  });
  it('avec données : valeur nette, dette due, budget dépassé, doublons', () => {
    const raw: FinanceSummaryRaw = {
      ...empty,
      accounts: [
        { id: 'a', name: 'Chèques', type: 'chequing', institution: 'Desjardins', source: 'manual', archived: false, balance_cents: 350000 },
        { id: 'b', name: 'Visa', type: 'credit', institution: null, source: 'manual', archived: false, balance_cents: 8600 },
      ],
      net_worth_cents: 341400, income_cents: 300000, expense_cents: 28600, tx_count: 5,
      budgets: [{ id: 'x', category_id: 'c', name: 'Épicerie', limit_cents: 20000, spent_cents: 24100 }],
      duplicates: 2,
    };
    const t = text(renderToStaticMarkup(<FinanceOverview m={financeModel(raw)} monthName="décembre 2026" actions={{ addAccount: fa, setAccountArchived: fa }} />));
    expect(t).toContain('3 414,00 $');
    expect(t).toContain('86,00 $ dû');
    expect(t).toContain('Dépassé de 41,00 $');
    expect(t).toContain('2 groupes de doublons possibles');
    expect(t).toContain('Taux d’épargne 90 %');
  });
});

describe('transactions', () => {
  it('formulaire sans compte : demande d’en créer un', () => {
    expect(text(renderToStaticMarkup(<TxForm accounts={[]} categories={[]} today="2026-12-17" action={fa} back="/finance" />))).toContain('Ajoute d’abord un compte');
  });
  it('formulaire : dépense par défaut, date max aujourd’hui', () => {
    const html = renderToStaticMarkup(<TxForm accounts={[{ id: 'a', name: 'Chèques' }]} categories={[{ id: 'c', name: 'Épicerie', kind: 'expense' }, { id: 'd', name: 'Salaire', kind: 'income' }]} today="2026-12-17" action={fa} back="/finance" />);
    expect(html).toContain('max="2026-12-17"');
    expect(text(html)).toContain('Épicerie');
    expect(text(html)).not.toContain('Salaire');
  });
  it('liste : signes et transfert', () => {
    const t = text(renderToStaticMarkup(<TxList back="/finance/transactions" actions={{ deleteTransaction: fa }}
      accounts={new Map([['a', 'Chèques'], ['b', 'CELI']])} categories={new Map([['c', 'Épicerie']])}
      rows={[
        { id: '1', type: 'expense', amount: '45.10', date: '2026-12-02', description: 'Metro', source: 'manual', account_id: 'a', to_account_id: null, category_id: 'c' },
        { id: '2', type: 'transfer', amount: 500, date: '2026-12-01', description: null, source: 'recurring', account_id: 'a', to_account_id: 'b', category_id: null },
      ]} />));
    expect(t).toContain('−45,10 $');
    expect(t).toContain('Chèques → CELI');
    expect(t).toContain('récurrence');
  });
  it('import : rien avant le choix du fichier', () => {
    const t = text(renderToStaticMarkup(<CsvImport accounts={[{ id: 'a', name: 'Chèques' }]} today="2026-12-17" action={async (s) => s} />));
    expect(t).toContain('Relevé (.csv)');
    expect(t).not.toContain('Importer ');
  });
});

describe('rapports', () => {
  it('mois sans données marqués comme tels', () => {
    const t = text(renderToStaticMarkup(<MonthsChart points={[
      { month: '2026-11', income_cents: 0, expense_cents: 0, has_data: false },
      { month: '2026-12', income_cents: 300000, expense_cents: 28600, has_data: true },
    ]} />));
    expect(t).toContain('Aucune donnée');
    expect(t).toContain('2 714,00 $');
  });
});
