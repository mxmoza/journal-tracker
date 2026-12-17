import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { dayModel, monthModel, type DailyQuestion, type DayRaw } from '@lifeos/core';
import { CheckinForm } from '@/components/CheckinForm';
import { DailySetup } from '@/components/DailySetup';
import { HistoryMonth } from '@/components/HistoryMonth';

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const noop = async () => ({ ok: true, message: null });
const fa = async () => {};

const Q: DailyQuestion[] = [
  { key: 'work_hours', slot: 'evening', label: 'Heures de travail', answer_type: 'number' },
  { key: 'work_focus', slot: 'evening', label: 'Qualité de concentration', answer_type: 'scale', show_if: { question: 'work_hours', gte: 0.5 } },
  { key: 'energie', slot: 'evening', label: 'Énergie', answer_type: 'choice', options: ['basse', 'haute'] },
];
const raw: DayRaw = {
  date: '2026-12-17', morning: null, evening: null, habit_values: {}, questions: Q,
  habits: [{ id: '11111111-1111-4111-8111-111111111111', name: 'Lecture', kind: 'duration', target: 20, slot: 'evening', active: true }],
};

describe('bilan du soir', () => {
  it('vide : les 5 prières, la question conditionnelle cachée, rien de pré-rempli', () => {
    const m = dayModel(raw, '2026-12-17');
    const html = renderToStaticMarkup(<CheckinForm kind="evening" date={m.date} initial={null} questions={m.questions.evening} habits={m.habits.evening} action={noop} />);
    const t = text(html);
    for (const p of ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha', 'Coran (minutes)', 'Eau (ml)', 'Entraînement fait ?', 'Heures de travail', 'Énergie', 'Lecture', 'objectif 20 min', 'Bilan personnel']) expect(t).toContain(p);
    expect(t).not.toContain('Qualité de concentration');
    expect(html).not.toContain('checked=""');
    expect(t).toContain('Enregistrer');
  });
  it('rempli : les réponses s’affichent et la question conditionnelle apparaît', () => {
    const evening = { id: 'x', date: '2026-12-17', kind: 'evening', fajr: true, dhuhr: true, asr: null, maghrib: null, isha: null, mood: 4,
      quran_minutes: 15, workout_done: true, cardio_minutes: null, water_ml: 1500, sleep_quality: null, sleep_hours: null,
      answers: { work_hours: 7, work_focus: 4 }, note: 'Bonne journée' } as const;
    const m = dayModel({ ...raw, evening: { ...evening, answers: { ...evening.answers } }, habit_values: { '11111111-1111-4111-8111-111111111111': 25 } }, '2026-12-17');
    const html = renderToStaticMarkup(<CheckinForm kind="evening" date={m.date} initial={m.evening} questions={m.questions.evening} habits={m.habits.evening} action={noop} />);
    expect(text(html)).toContain('Qualité de concentration');
    expect(html).toContain('value="1500"');
    expect(html).toContain('value="25"');
    expect(html).toContain('Bonne journée');
    expect(html.match(/checked=""/g)!.length).toBe(5); // fajr, dhuhr, entraînement oui, concentration 4, humeur 4
    expect(text(html)).toContain('Mettre à jour');
  });
  it('matin : sommeil et humeur, pas de prières', () => {
    const t = text(renderToStaticMarkup(<CheckinForm kind="morning" date="2026-12-17" initial={null} questions={[]} habits={[]} action={noop} />));
    expect(t).toContain('Qualité du sommeil');
    expect(t).toContain('Heures de sommeil');
    expect(t).not.toContain('Fajr');
  });
});

describe('historique', () => {
  it('mois vide : aucun chiffre inventé', () => {
    const t = text(renderToStaticMarkup(<HistoryMonth m={monthModel('2026-12', [], '2026-12-17')} today="2026-12-17" />));
    expect(t).toContain('Aucun bilan ce mois-ci.');
    expect(t).not.toMatch(/\d\/5/);
    expect(t).not.toMatch(/%/);
  });
  it('mois avec données', () => {
    const html = renderToStaticMarkup(<HistoryMonth m={monthModel('2026-12', [
      { date: '2026-12-16', morning: true, evening: true, prayers: 5, workout: true, mood: 4, habits_done: 1 },
      { date: '2026-12-17', morning: false, evening: true, prayers: 3, workout: false, mood: null, habits_done: 0 },
    ], '2026-12-17')} today="2026-12-17" />);
    const t = text(html);
    expect(t).toContain('80 %');
    expect(t).toContain('5/5');
    expect(html).toContain('href="/daily?date=2026-12-16"');
    expect(html).not.toContain('href="/daily?date=2026-12-18"');
    expect(html).toContain('aria-label="16 : matin et soir, 5 prières sur 5, entraînement"');
  });
});

describe('personnalisation', () => {
  it('liste habitudes et questions avec leurs conditions', () => {
    const t = text(renderToStaticMarkup(<DailySetup
      habits={[{ id: 'h1', name: 'Lecture', kind: 'duration', target: 20, slot: 'evening', active: true },
        { id: 'h2', name: 'Vieille', kind: 'boolean', target: null, slot: 'morning', active: false }]}
      questions={[
        { key: 'workout_planned', slot: 'morning', label: 'Entraînement prévu ?', answer_type: 'boolean', active: true },
        { key: 'workout_plan', slot: 'morning', label: 'Quel entraînement ?', answer_type: 'text', show_if: { question: 'workout_planned', equals: true }, active: true },
      ]}
      actions={{ addHabit: fa, setHabitActive: fa, addQuestion: fa, setQuestionActive: fa, restoreDefaults: fa }} />));
    expect(t).toContain('Lecture · Soir · Minutes · objectif 20');
    expect(t).toContain('Réactiver');
    expect(t).toContain('si « Entraînement prévu ? »');
    expect(t).toContain('Matin : Entraînement prévu ? = oui');
  });
});
