import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { TaskRow } from '@lifeos/core';
import { WorkoutForm } from '@/components/WorkoutForm';
import { TaskForm, TaskList } from '@/components/Tasks';

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, ' ');
const fa = async () => {};
const task = (o: Partial<TaskRow>): TaskRow => ({ id: 't', title: 'Payer le loyer', priority: 2, due_date: null, recurrence: null, project_id: null, goal_id: null, notes: null, done_at: null, done_on: null, ...o });

describe('séance', () => {
  it('nouvelle séance : musculation par défaut, une ligne d’exercice, date max aujourd’hui', () => {
    const html = renderToStaticMarkup(<WorkoutForm today="2026-12-17" action={fa} />);
    expect(html).toContain('max="2026-12-17"');
    expect(text(html)).toContain('Exercices');
    expect(html).toContain('aria-label="Exercice 1"');
    expect(html).not.toContain('name="distance_km"');
  });
  it('modification : reprend les groupes de séries', () => {
    const html = renderToStaticMarkup(<WorkoutForm today="2026-12-17" action={fa} initial={{
      id: 'w', date: '2026-12-15', kind: 'strength', duration_min: 45, distance_km: null, calories: null, note: null,
      groups: [{ exercise: 'Squat', count: 4, reps: 8, weight_kg: 80 }],
    }} />);
    expect(html).toContain('value="Squat"');
    expect(html).toContain('name="id" value="w"');
    expect(text(html)).toContain('Enregistrer');
  });
  it('cardio : distance et calories', () => {
    const html = renderToStaticMarkup(<WorkoutForm today="2026-12-17" action={fa} initial={{ id: 'c', date: '2026-12-16', kind: 'cardio', duration_min: 30, distance_km: 5, calories: null, note: null, groups: [] }} />);
    expect(html).toContain('name="distance_km"');
    expect(html).not.toContain('aria-label="Exercice 1"');
  });
});

describe('tâches', () => {
  it('retard, priorité, répétition et projet affichés', () => {
    const t = text(renderToStaticMarkup(<TaskList today="2026-12-17" back="/productivity" projects={new Map([['p', 'Maison']])} actions={{ toggle: fa, remove: fa }}
      tasks={[task({ due_date: '2026-12-10', priority: 1, recurrence: 'monthly', project_id: 'p' })]} />));
    expect(t).toContain('en retard depuis le');
    expect(t).toContain('Urgente');
    expect(t).toContain('Chaque mois');
    expect(t).toContain('Maison');
  });
  it('tâche faite : bouton pour rouvrir, pas de modification', () => {
    const html = renderToStaticMarkup(<TaskList today="2026-12-17" back="/productivity" projects={new Map()} actions={{ toggle: fa, remove: fa }}
      tasks={[task({ done_at: '2026-12-17T15:00:00Z', done_on: '2026-12-17' })]} />);
    expect(html).toContain('Rouvrir');
    expect(html).toContain('name="done" value="1"');
    expect(text(html)).not.toContain('Modifier');
  });
  it('liste vide : rien', () => {
    expect(renderToStaticMarkup(<TaskList today="2026-12-17" back="/productivity" projects={new Map()} actions={{ toggle: fa, remove: fa }} tasks={[]} />)).toBe('');
  });
  it('formulaire : projets et objectifs proposés', () => {
    const t = text(renderToStaticMarkup(<TaskForm action={fa} back="/productivity" today="2026-12-17" projects={[{ id: 'p', name: 'Maison' }]} goals={[{ id: 'g', name: 'Lire 12 livres' }]} />));
    expect(t).toContain('Maison');
    expect(t).toContain('Lire 12 livres');
    expect(t).toContain('Chaque semaine');
  });
});
