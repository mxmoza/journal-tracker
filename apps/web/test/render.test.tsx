import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { overviewModel, type OverviewRaw } from '@lifeos/core';
import { OverviewView } from '@/components/OverviewView';
import { SettingsForm } from '@/components/SettingsForm';
import { SECTIONS } from '@/lib/sections';

const empty: OverviewRaw = {
  today: '2026-12-17', checkins_today: [], evening_checkins: [], tasks_open: [], tasks_overdue: 0, tasks_due_today: 0,
  tasks_done_today: 0, month_income_cents: 0, month_expense_cents: 0, accounts_count: 0, net_worth_cents: null,
  weight: null, weight_30d_ago: null, goals_active: 0, next_goal: null,
};
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('aperçu', () => {
  it('compte neuf : uniquement des états vides, aucun chiffre', () => {
    const t = text(renderToStaticMarkup(<OverviewView m={overviewModel(empty)} />));
    for (const s of ['Aucun bilan du soir cette semaine.', 'Aucun entraînement noté.', 'Rien de prévu pour aujourd’hui.',
      'Aucun objectif actif.', 'Aucun compte ajouté.', 'Aucune transaction ce mois-ci.', 'Aucune pesée enregistrée.']) {
      expect(t).toContain(s);
    }
    expect(t).not.toMatch(/\d+\s?%/);
    expect(t).not.toMatch(/\$/);
    expect(t).toContain('jeudi 17 décembre');
  });

  it('affiche les vraies valeurs reçues', () => {
    const all = { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true };
    const t = text(renderToStaticMarkup(
      <OverviewView name="Moza" m={overviewModel({
        ...empty,
        checkins_today: ['morning'],
        evening_checkins: [{ date: '2026-12-16', ...all, workout_done: true }],
        tasks_open: [{ id: '1', title: 'Payer le loyer', priority: 1, due_date: '2026-12-15' }],
        tasks_overdue: 1,
        accounts_count: 2, net_worth_cents: 318980,
        month_income_cents: 250010, month_expense_cents: 15030,
        weight: { date: '2026-12-16', kg: 80.9 }, weight_30d_ago: { date: '2026-11-10', kg: 82.4 },
      })} />,
    ));
    expect(t).toContain('Bonjour, Moza');
    expect(t).toContain('Bilan du matin fait');
    expect(t).toContain('Bilan du soir à faire');
    expect(t).toContain('100 %');
    expect(t).toContain('Payer le loyer');
    expect(t).toContain('1 en retard');
    expect(t).toMatch(/3\s189,80\s\$/);
    expect(t).toMatch(/\+2\s349,80\s\$/);
    expect(t).toContain('-1,5 kg en 30 jours');
  });
});

describe('paramètres', () => {
  it('pré-remplit le formulaire', () => {
    const html = renderToStaticMarkup(
      <SettingsForm action={async () => {}} timezones={['America/Toronto', 'Europe/Paris']}
        v={{ email: 'moi@exemple.ca', display_name: 'Moza', timezone: 'America/Toronto', theme: 'dark', height_cm: 178,
          morning_time: '06:45:00', evening_time: '21:30:00', morning_enabled: true, evening_enabled: false,
          task_reminders: true, weekly_report: true, monthly_report: false,
          bill_reminders: true, budget_alerts: false, goal_reminders: true, email_enabled: false, push_enabled: true }} />,
    );
    expect(html).toContain('value="Moza"');
    expect(html).toContain(`checked="" value="dark"`);
    expect(html).toContain('value="06:45"');
    expect(html).toMatch(/name="evening_enabled"\/>/);
    expect(html).toContain('Dollar canadien (CAD)');
    expect(html).toMatch(/name="budget_alerts"\/>/);
    expect(html).toContain('Courriel à moi@exemple.ca');
  });
});

describe('navigation', () => {
  it('les 9 sections du cahier des charges', () => {
    expect(SECTIONS.map((s) => s.label)).toEqual(['Aperçu', 'Suivi quotidien', 'Finances', 'Santé', 'Productivité', 'Objectifs', 'Analytique', 'Calendrier', 'Paramètres']);
  });
});
