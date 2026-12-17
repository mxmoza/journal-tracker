import Link from 'next/link';
import { PRIORITY_LABEL, RECURRENCE_LABEL, type TaskRow } from '@lifeos/core';
import { shortDate } from '@/lib/format';

type FA = (f: FormData) => Promise<void>;
export interface Named { id: string; name: string }

export function TaskList({ tasks, back, today, projects, actions }: { tasks: TaskRow[]; back: string; today: string; projects: Map<string, string>; actions: { toggle: FA; remove: FA } }) {
  if (tasks.length === 0) return null;
  const sep = back.includes('?') ? '&' : '?';
  return (
    <ul className="rows">{tasks.map((t) => {
      const done = !!t.done_at;
      return (
        <li key={t.id} className="task-row">
          <form action={actions.toggle}>
            <input type="hidden" name="back" value={back} /><input type="hidden" name="id" value={t.id} /><input type="hidden" name="done" value={done ? '1' : '0'} />
            <button type="submit" className={`task-check${done ? ' done' : ''}`} aria-label={done ? `Rouvrir « ${t.title} »` : `Marquer « ${t.title} » comme faite`}>{done ? '✓' : ''}</button>
          </form>
          <span className="grow">
            <span className={t.priority === 1 && !done ? 'prio-1' : undefined} style={done ? { textDecoration: 'line-through', color: 'var(--text-3)' } : undefined}>{t.title}</span>
            <br /><span className="faint">
              {[t.due_date && (t.due_date < today && !done ? `en retard depuis le ${shortDate(t.due_date)}` : shortDate(t.due_date)),
                t.priority !== 2 && PRIORITY_LABEL[t.priority as 1 | 2 | 3 | 4],
                t.recurrence && RECURRENCE_LABEL[t.recurrence as keyof typeof RECURRENCE_LABEL],
                t.project_id && projects.get(t.project_id)].filter(Boolean).join(' · ')}
            </span>
            {t.notes && <><br /><span className="faint">{t.notes}</span></>}
          </span>
          <span className="form-foot">
            {!done && <Link href={`${back}${sep}edit=${t.id}`}>Modifier</Link>}
            <form action={actions.remove}><input type="hidden" name="back" value={back} /><input type="hidden" name="id" value={t.id} />
              <button className="link" type="submit" aria-label={`Supprimer « ${t.title} »`}>Supprimer</button></form>
          </span>
        </li>
      );
    })}</ul>
  );
}

export function TaskForm({ action, back, today, projects, goals, initial }: { action: FA; back: string; today: string; projects: Named[]; goals: Named[]; initial?: TaskRow }) {
  const p = initial?.id ?? 'new';
  return (
    <form action={action} className="stack-lg" style={{ gap: 'var(--space-3)' }} aria-label={initial ? 'Modifier la tâche' : 'Nouvelle tâche'}>
      <input type="hidden" name="back" value={back} />
      {initial && <input type="hidden" name="id" value={initial.id} />}
      <div className="field"><label htmlFor={`${p}-title`}>Tâche</label><input id={`${p}-title`} name="title" required maxLength={200} defaultValue={initial?.title} /></div>
      <div className="row3">
        <div className="field"><label htmlFor={`${p}-due`}>Échéance</label><input id={`${p}-due`} name="due_date" type="date" min={initial ? undefined : today} defaultValue={initial?.due_date ?? ''} /></div>
        <div className="field"><label htmlFor={`${p}-prio`}>Priorité</label>
          <select id={`${p}-prio`} name="priority" defaultValue={String(initial?.priority ?? 2)}>{Object.entries(PRIORITY_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        <div className="field"><label htmlFor={`${p}-rec`}>Répétition</label>
          <select id={`${p}-rec`} name="recurrence" defaultValue={initial?.recurrence ?? ''}><option value="">Aucune</option>{Object.entries(RECURRENCE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      </div>
      <div className="row2">
        <div className="field"><label htmlFor={`${p}-proj`}>Projet</label>
          <select id={`${p}-proj`} name="project_id" defaultValue={initial?.project_id ?? ''}><option value="">Aucun</option>{projects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
        <div className="field"><label htmlFor={`${p}-goal`}>Objectif</label>
          <select id={`${p}-goal`} name="goal_id" defaultValue={initial?.goal_id ?? ''}><option value="">Aucun</option>{goals.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
      </div>
      <div className="field"><label htmlFor={`${p}-notes`}>Notes</label><input id={`${p}-notes`} name="notes" maxLength={2000} defaultValue={initial?.notes ?? ''} /></div>
      <div><button className="primary" type="submit">{initial ? 'Enregistrer' : 'Ajouter'}</button></div>
    </form>
  );
}
