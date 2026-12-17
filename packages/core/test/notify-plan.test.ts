import { describe, expect, it } from 'vitest';
import { chunk, missingConfig, planDeliveries, readPushTickets, type PendingDelivery } from '../../../supabase/functions/_shared/notify-plan';
import { localReminders, safeLink, NOTIFICATION_KINDS, NOTIFICATION_LABEL } from '../src';

const row = (o: Partial<PendingDelivery>): PendingDelivery => ({
  id: 'n1', kind: 'tasks_due', title: 'Tâches du jour', body: '1 tâche prévue aujourd’hui.', link: '/productivity',
  email: null, push_tokens: null, ...o,
});

describe('envoi des rappels', () => {
  it('ne prépare rien sans canal', () => {
    expect(planDeliveries([row({})], 'https://x.app')).toEqual({ emails: [], pushes: [] });
  });
  it('courriel avec lien absolu, push par appareil', () => {
    const { emails, pushes } = planDeliveries([row({ email: 'a@b.c', push_tokens: ['T1', 'T2'] })], 'https://x.app/');
    expect(emails).toHaveLength(1);
    expect(emails[0]!.subject).toBe('LIFE OS · Tâches du jour');
    expect(emails[0]!.text).toContain('https://x.app/productivity');
    expect(pushes.map((p) => p.to)).toEqual(['T1', 'T2']);
    expect(pushes[0]!.data).toEqual({ id: 'n1', link: '/productivity' });
  });
  it('sans adresse du site, pas de lien dans le courriel', () => {
    expect(planDeliveries([row({ email: 'a@b.c' })], null).emails[0]!.text).not.toContain('http');
  });
  it('lit les tickets Expo', () => {
    const { pushes } = planDeliveries([row({ push_tokens: ['T1', 'T2'] }), row({ id: 'n2', push_tokens: ['T3'] })], null);
    const r = readPushTickets(pushes, [
      { status: 'error', details: { error: 'DeviceNotRegistered' } },
      { status: 'ok', id: 'x' },
      { status: 'error', details: { error: 'MessageRateExceeded' } },
    ]);
    expect(r.sentIds).toEqual(['n1']);
    expect(r.badTokens).toEqual(['T1']);
  });
  it('paquets et clés manquantes', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(missingConfig(() => undefined).email).toEqual(['RESEND_API_KEY', 'NOTIFY_FROM_EMAIL']);
    expect(missingConfig((k) => (k === 'RESEND_API_KEY' ? 'k' : undefined)).email).toEqual(['NOTIFY_FROM_EMAIL']);
  });
});

describe('rappels', () => {
  it('rappels locaux selon les réglages', () => {
    expect(localReminders({ morning_time: '07:15:00', evening_time: '21:30', morning_enabled: true, evening_enabled: false }))
      .toEqual([{ id: 'morning', hour: 7, minute: 15, title: 'Bilan du matin', body: expect.any(String) }]);
    expect(localReminders({ morning_time: '07:00', evening_time: '21:30', morning_enabled: false, evening_enabled: false })).toEqual([]);
  });
  it('liens internes seulement', () => {
    expect(safeLink('/finance')).toBe('/finance');
    expect(safeLink('//evil.com')).toBeNull();
    expect(safeLink('https://evil.com')).toBeNull();
    expect(safeLink(null)).toBeNull();
  });
  it('chaque type a un libellé', () => {
    for (const k of NOTIFICATION_KINDS) expect(NOTIFICATION_LABEL[k]).toBeTruthy();
  });
});
