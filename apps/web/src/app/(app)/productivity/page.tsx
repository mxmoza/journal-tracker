import Link from 'next/link';
import { groupTasks, type TaskRow } from '@lifeos/core';
import { Notices } from '@/components/Finance';
import { TaskForm, TaskList } from '@/components/Tasks';
import { shortDate } from '@/lib/format';
import { financeContext } from '@/lib/finance';
import { deleteProject, deleteTask, saveProject, saveTask, setProjectStatus, toggleTask } from './actions';
import { readFlash } from '@/lib/flash';

export const dynamic = 'force-dynamic';
const STATUS = { active: 'En cours', paused: 'En pause', done: 'Terminé', archived: 'Archivé' } as const;

export default async function ProductivityPage({ searchParams }: { searchParams: Promise<{ project?: string; edit?: string; n?: string }> }) {
  const sp = await searchParams;
  const flash = await readFlash(sp.n);
  const { supabase, today } = await financeContext();
  const [tq, pq, gq] = await Promise.all([
    supabase.from('tasks').select('id, title, priority, due_date, recurrence, project_id, goal_id, notes, done_at, done_on')
      .or(`done_at.is.null,done_on.eq.${today}`).order('due_date', { nullsFirst: false }).limit(500),
    supabase.from('projects').select('id, name, status, deadline').order('created_at'),
    supabase.from('goals').select('id, title').eq('status', 'active').order('created_at'),
  ]);
  const err = tq.error ?? pq.error ?? gq.error;
  if (err) return <p className="notice err" role="alert">Impossible de charger tes tâches : {err.message}.</p>;
  const projects = pq.data ?? [];
  const project = projects.find((p) => p.id === sp.project);
  const all = (tq.data ?? []) as TaskRow[];
  const tasks = project ? all.filter((t) => t.project_id === project.id) : all;
  const g = groupTasks(tasks, today);
  const names = new Map(projects.map((p) => [p.id, p.name]));
  const back = project ? `/productivity?project=${project.id}` : '/productivity';
  const editing = sp.edit ? all.find((t) => t.id === sp.edit && !t.done_at) : undefined;
  const openBy = new Map<string, number>();
  for (const t of all) if (!t.done_at && t.project_id) openBy.set(t.project_id, (openBy.get(t.project_id) ?? 0) + 1);
  const listActions = { toggle: toggleTask, remove: deleteTask };
  const groups: [string, TaskRow[]][] = [['En retard', g.overdue], ['Aujourd’hui', g.today], ['7 prochains jours', g.week], ['Plus tard', g.later], ['Sans date', g.someday], ['Faites aujourd’hui', g.doneToday]];
  const active = projects.filter((p) => p.status === 'active' || p.status === 'paused');
  return (
    <>
      <div className="page-head">
        <h1>Productivité{project ? ` · ${project.name}` : ''}</h1>
        <nav className="head-links" aria-label="Projets">
          <Link href="/productivity" aria-current={!project ? 'page' : undefined}>Toutes</Link>
          {active.map((p) => <Link key={p.id} href={`/productivity?project=${p.id}`} aria-current={project?.id === p.id ? 'page' : undefined}>{p.name}</Link>)}
        </nav>
      </div>
      <Notices {...flash} />
      <div className="grid">
        <section className="card span-8" aria-labelledby="t-list">
          <h2 id="t-list">{g.openCount} tâche{g.openCount > 1 ? 's' : ''} ouverte{g.openCount > 1 ? 's' : ''}</h2>
          {tasks.length === 0 ? <p className="empty">Aucune tâche{project ? ' dans ce projet' : ''}. Ajoute la première à droite.</p>
            : groups.filter(([, l]) => l.length).map(([label, list]) => (
              <div key={label} className="stack-lg" style={{ gap: 'var(--space-1)' }}>
                <h3 className="sub-head">{label} <span className="faint">· {list.length}</span></h3>
                <TaskList tasks={list} back={back} today={today} projects={names} actions={listActions} />
              </div>
            ))}
        </section>
        <section className="card span-4" aria-labelledby="t-new">
          <h2 id="t-new">{editing ? 'Modifier la tâche' : 'Nouvelle tâche'}</h2>
          <TaskForm key={editing?.id ?? 'new'} action={saveTask} back={back} today={today} initial={editing}
            projects={active.map((p) => ({ id: p.id, name: p.name }))} goals={(gq.data ?? []).map((x) => ({ id: x.id, name: x.title }))} />
          {editing && <Link className="card-link" href={back}>Annuler</Link>}
        </section>
        <section className="card span-12" aria-labelledby="t-proj">
          <h2 id="t-proj">Projets</h2>
          {projects.length === 0 ? <p className="empty">Aucun projet.</p> : (
            <ul className="rows">{projects.map((p) => (
              <li key={p.id}>
                <span><Link href={`/productivity?project=${p.id}`}>{p.name}</Link><br />
                  <span className="faint">{STATUS[p.status as keyof typeof STATUS]} · {openBy.get(p.id) ?? 0} tâche{(openBy.get(p.id) ?? 0) > 1 ? 's' : ''} ouverte{(openBy.get(p.id) ?? 0) > 1 ? 's' : ''}{p.deadline ? ` · échéance ${shortDate(p.deadline)}` : ''}</span></span>
                <span className="form-foot">
                  <form action={setProjectStatus} className="form-foot"><input type="hidden" name="back" value={back} /><input type="hidden" name="id" value={p.id} />
                    <label className="sr-only" htmlFor={`ps-${p.id}`}>Statut de {p.name}</label>
                    <select id={`ps-${p.id}`} name="status" defaultValue={p.status}>{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                    <button className="link" type="submit">Changer</button></form>
                  <form action={deleteProject}><input type="hidden" name="back" value={back} /><input type="hidden" name="id" value={p.id} />
                    <button className="link" type="submit" aria-label={`Supprimer le projet ${p.name}`}>Supprimer</button></form>
                </span>
              </li>
            ))}</ul>
          )}
          <form action={saveProject} className="inline-form" aria-label="Nouveau projet">
            <input type="hidden" name="back" value={back} />
            <div className="row2">
              <div className="field"><label htmlFor="p-name">Nouveau projet</label><input id="p-name" name="name" required maxLength={80} /></div>
              <div className="field"><label htmlFor="p-dl">Échéance</label><input id="p-dl" name="deadline" type="date" /></div>
            </div>
            <div><button className="primary" type="submit">Créer</button></div>
          </form>
        </section>
      </div>
    </>
  );
}
