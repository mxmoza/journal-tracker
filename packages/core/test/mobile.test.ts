import { describe, expect, it } from 'vitest';
import { agendaDays, MOBILE_BAR, MOBILE_MORE, MOBILE_TABS, prepareHealthImport, tabForLink, workoutKindFromActivity, type CalendarItem } from '../src';

describe('navigation mobile', () => {
  it('chaque onglet a un libellé, 4 en bas plus « Plus »', () => {
    expect(MOBILE_BAR).toHaveLength(5);
    for (const t of [...MOBILE_BAR, ...MOBILE_MORE]) expect(MOBILE_TABS[t]).toBeTruthy();
  });
  it('lien d’un rappel vers le bon onglet', () => {
    expect(tabForLink('/finance')).toBe('finance');
    expect(tabForLink('/analytics?days=7')).toBe('stats');
    expect(tabForLink('/productivity')).toBe('tasks');
    expect(tabForLink('/')).toBe('overview');
    expect(tabForLink('//evil.com')).toBe('reminders');
    expect(tabForLink(null)).toBe('reminders');
    expect(tabForLink('/inconnu')).toBe('reminders');
  });
});

describe('agenda', () => {
  it('jours à venir seulement, sans ce qui est déjà fait', () => {
    const items: CalendarItem[] = [
      { date: '2026-12-16', kind: 'task', title: 'Hier', id: '1' },
      { date: '2026-12-17', kind: 'task', title: 'Aujourd’hui', id: '2' },
      { date: '2026-12-17', kind: 'checkin', title: 'matin', id: '3' },
      { date: '2026-12-20', kind: 'recurring', title: 'Loyer', id: '4' },
      { date: '2027-01-30', kind: 'goal', title: 'Loin', id: '5' },
    ];
    expect(agendaDays(items, '2026-12-17')).toEqual([
      { date: '2026-12-17', items: [items[1]] },
      { date: '2026-12-20', items: [items[3]] },
    ]);
    expect(agendaDays([], '2026-12-17')).toEqual([]);
  });
});

describe('import santé', () => {
  it('types d’activité', () => {
    expect(workoutKindFromActivity('HKWorkoutActivityTypeRunning')).toBe('cardio');
    expect(workoutKindFromActivity('TraditionalStrengthTraining')).toBe('strength');
    expect(workoutKindFromActivity('EXERCISE_TYPE_YOGA')).toBe('mobility');
    expect(workoutKindFromActivity('EXERCISE_TYPE_SOCCER')).toBe('sport');
    expect(workoutKindFromActivity('Dance')).toBe('other');
  });
  it('date locale, une pesée par jour, valeurs impossibles écartées', () => {
    const { payload, rejected } = prepareHealthImport([
      { kind: 'weight', at: '2026-12-17T03:00:00Z', kg: 80.456 },         // 16 déc. à Toronto
      { kind: 'weight', at: '2026-12-16T13:00:00Z', kg: 81 },             // même jour local, plus tôt
      { kind: 'weight', at: '2026-12-17T13:00:00Z', kg: 900 },            // impossible
      { kind: 'workout', id: 'W1', start: '2026-12-17T23:30:00Z', end: '2026-12-18T00:15:00Z', activity: 'HKWorkoutActivityTypeCycling', distanceKm: 18.234, calories: 412.6 },
      { kind: 'workout', id: 'W2', start: '2026-12-17T10:00:00Z', end: '2026-12-18T12:00:00Z', activity: 'Walking' }, // plus de 24 h
    ], 'America/Toronto');
    expect(payload.weigh_ins).toEqual([{ date: '2026-12-16', weight_kg: 80.46, body_fat_pct: null }]);
    expect(payload.workouts).toEqual([{ external_id: 'W1', date: '2026-12-17', kind: 'cardio', duration_min: 45, distance_km: 18.23, calories: 413 }]);
    expect(rejected).toBe(2);
  });
  it('rien reçu, rien envoyé', () => {
    expect(prepareHealthImport([], 'America/Toronto')).toEqual({ payload: { weigh_ins: [], workouts: [] }, rejected: 0 });
  });
});
