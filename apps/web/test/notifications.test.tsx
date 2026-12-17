import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { NotificationList } from '../src/components/Notifications';

const noop = async () => {};

describe('boîte de rappels', () => {
  it('vide : le dit, sans rappel inventé', () => {
    expect(renderToStaticMarkup(<NotificationList rows={[]} tz="America/Toronto" markRead={noop} />)).toContain('Aucun rappel');
  });
  it('affiche les rappels, lien interne seulement', () => {
    const html = renderToStaticMarkup(
      <NotificationList tz="America/Toronto" markRead={noop} rows={[
        { id: '1', kind: 'bill_due', title: 'Paiement demain', body: 'Loyer : 1 250,00 $ prévu demain.', link: '/finance',
          created_at: '2026-12-14T12:30:00Z', read_at: null },
        { id: '2', kind: 'tasks_due', title: 'Tâches du jour', body: '1 tâche.', link: 'https://evil.example',
          created_at: '2026-12-13T12:30:00Z', read_at: '2026-12-13T13:00:00Z' },
      ]} />,
    );
    expect(html).toContain('Loyer : 1 250,00 $ prévu demain.');
    expect(html).toContain('href="/finance"');
    expect(html).not.toContain('evil.example');
    expect(html.match(/Marquer lu/g)).toHaveLength(1);
    expect(html).toContain('14 décembre');
    expect(html).toContain('07 h 30');
  });
});
