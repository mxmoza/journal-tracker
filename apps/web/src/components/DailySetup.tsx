import type { DailyQuestion, Habit } from '@lifeos/core';

export type SetupHabit = Habit;
export type SetupQuestion = DailyQuestion & { active: boolean };
type FormAction = (f: FormData) => Promise<void>;

const SLOT = { morning: 'Matin', evening: 'Soir' } as const;
const KIND = { boolean: 'Oui / non', count: 'Nombre', duration: 'Minutes' } as const;
const TYPE = { boolean: 'Oui / non', number: 'Nombre', text: 'Texte', scale: 'Note de 1 à 5', choice: 'Choix' } as const;

/** Habitudes et questions : ajout, archivage, réactivation. Rien n'est supprimé, l'historique reste lisible. */
export function DailySetup({ habits, questions, actions }: {
  habits: SetupHabit[]; questions: SetupQuestion[];
  actions: { addHabit: FormAction; setHabitActive: FormAction; addQuestion: FormAction; setQuestionActive: FormAction; restoreDefaults: FormAction };
}) {
  const conditionable = questions.filter((q) => q.active && q.answer_type === 'boolean');
  const labelOf = (slot: string, key: string) => questions.find((q) => q.slot === slot && q.key === key)?.label ?? key;
  return (
    <div className="grid">
      <section className="card span-6" aria-labelledby="h-habits">
        <h2 id="h-habits">Habitudes</h2>
        {habits.length === 0 ? <p className="empty">Aucune habitude pour l’instant.</p> : (
          <ul className="rows">
            {habits.map((h) => (
              <li key={h.id} className={h.active ? undefined : 'faint'}>
                <span>{h.name} <span className="faint">· {SLOT[h.slot]} · {KIND[h.kind]}{h.target ? ` · objectif ${Number(h.target)}` : ''}</span></span>
                <form action={actions.setHabitActive}>
                  <input type="hidden" name="id" value={h.id} />
                  <input type="hidden" name="active" value={String(!h.active)} />
                  <button className="link" type="submit">{h.active ? 'Archiver' : 'Réactiver'}</button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <form action={actions.addHabit} className="inline-form" aria-label="Ajouter une habitude">
          <div className="field"><label htmlFor="h-name">Nouvelle habitude</label><input id="h-name" name="name" type="text" maxLength={80} required /></div>
          <div className="row3">
            <div className="field"><label htmlFor="h-slot">Bilan</label>
              <select id="h-slot" name="slot" defaultValue="evening"><option value="morning">Matin</option><option value="evening">Soir</option></select></div>
            <div className="field"><label htmlFor="h-kind">Type</label>
              <select id="h-kind" name="kind" defaultValue="boolean">{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            <div className="field"><label htmlFor="h-target">Objectif</label><input id="h-target" name="target" type="number" min={1} step={1} inputMode="numeric" /></div>
          </div>
          <div><button className="primary" type="submit">Ajouter</button></div>
        </form>
      </section>

      <section className="card span-6" aria-labelledby="h-questions">
        <h2 id="h-questions">Questions</h2>
        {questions.length === 0 ? <p className="empty">Aucune question.</p> : (['morning', 'evening'] as const).map((slot) => (
          <div key={slot}>
            <h3 className="sub-head">{slot === 'morning' ? 'Bilan du matin' : 'Bilan du soir'}</h3>
            <ul className="rows">
              {questions.filter((q) => q.slot === slot).map((q) => (
                <li key={q.key} className={q.active ? undefined : 'faint'}>
                  <span>{q.label} <span className="faint">· {TYPE[q.answer_type]}{q.show_if && 'question' in q.show_if ? ` · si « ${labelOf(slot, q.show_if.question)} »` : ''}</span></span>
                  <form action={actions.setQuestionActive}>
                    <input type="hidden" name="slot" value={q.slot} />
                    <input type="hidden" name="key" value={q.key} />
                    <input type="hidden" name="active" value={String(!q.active)} />
                    <button className="link" type="submit">{q.active ? 'Masquer' : 'Réactiver'}</button>
                  </form>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <form action={actions.addQuestion} className="inline-form" aria-label="Ajouter une question">
          <div className="field"><label htmlFor="q-label">Nouvelle question</label><input id="q-label" name="label" type="text" maxLength={200} required /></div>
          <div className="row3">
            <div className="field"><label htmlFor="q-slot">Bilan</label>
              <select id="q-slot" name="slot" defaultValue="evening"><option value="morning">Matin</option><option value="evening">Soir</option></select></div>
            <div className="field"><label htmlFor="q-type">Réponse</label>
              <select id="q-type" name="answer_type" defaultValue="text">{Object.entries(TYPE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            <div className="field"><label htmlFor="q-dep">Afficher seulement si</label>
              <select id="q-dep" name="depends_on" defaultValue="">
                <option value="">Toujours</option>
                {conditionable.map((q) => <option key={`${q.slot}-${q.key}`} value={q.key}>{SLOT[q.slot]} : {q.label} = oui</option>)}
              </select></div>
          </div>
          <div className="field"><label htmlFor="q-options">Réponses possibles (pour « Choix »)</label>
            <input id="q-options" name="options" type="text" placeholder="basse, moyenne, haute" />
            <span className="hint">Sépare-les par des virgules.</span></div>
          <div><button className="primary" type="submit">Ajouter</button></div>
        </form>
        <form action={actions.restoreDefaults}><button className="ghost" type="submit">Remettre les questions par défaut</button></form>
      </section>
    </div>
  );
}
