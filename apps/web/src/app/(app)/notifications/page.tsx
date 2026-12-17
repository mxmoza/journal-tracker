import Link from 'next/link';
import type { NotificationRow } from '@lifeos/core';
import { NotificationList } from '@/components/Notifications';
import { financeContext } from '@/lib/finance';
import { deleteRead, markAllRead, markRead } from './actions';
import { readFlash } from '@/lib/flash';

export const dynamic = 'force-dynamic';

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ n?: string }> }) {
  const { saved, error } = await readFlash((await searchParams).n);
  const { supabase } = await financeContext();
  const [{ data: rows, error: loadError }, { data: profile }, { data: prefs }, { count: devices }] = await Promise.all([
    supabase.from('notifications').select('id, kind, title, body, link, created_at, read_at').order('created_at', { ascending: false }).limit(60),
    supabase.from('profiles').select('timezone').single(),
    supabase.from('notification_prefs').select('email_enabled, push_enabled').single(),
    supabase.from('push_tokens').select('id', { count: 'exact', head: true }),
  ]);
  if (loadError) return <div className="notice err" role="alert">Impossible de charger les rappels : {loadError.message}.</div>;
  const list = (rows ?? []) as NotificationRow[];
  const unread = list.filter((n) => !n.read_at).length;

  return (
    <>
      <div className="page-head"><h1>Rappels</h1></div>
      {saved && <p className="notice ok" role="status">{saved}</p>}
      {error && <p className="notice err" role="alert">{error}</p>}
      <div className="card">
        <div className="card-head">
          <h2>{unread === 0 ? 'Tout est lu' : unread === 1 ? '1 rappel non lu' : `${unread} rappels non lus`}</h2>
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            {unread > 0 && (
              <form action={markAllRead}><input type="hidden" name="back" value="/notifications" /><button className="ghost small" type="submit">Tout marquer lu</button></form>
            )}
            {list.length > unread && (
              <form action={deleteRead}><input type="hidden" name="back" value="/notifications" /><button className="ghost small" type="submit">Supprimer les lus</button></form>
            )}
          </div>
        </div>
        <NotificationList rows={list} tz={profile?.timezone ?? 'America/Toronto'} markRead={markRead} />
      </div>
      <div className="card">
        <h2>Envoi</h2>
        <p className="muted" style={{ margin: 0, fontSize: 'var(--font-sm)' }}>
          Courriel : {prefs?.email_enabled ? 'activé' : 'désactivé'}. Push : {prefs?.push_enabled ? 'activé' : 'désactivé'},{' '}
          {devices ? (devices === 1 ? '1 téléphone inscrit' : `${devices} téléphones inscrits`) : 'aucun téléphone inscrit (ouvre l’app mobile pour en inscrire un)'}.
        </p>
        <p className="faint" style={{ margin: 0, fontSize: 'var(--font-xs)' }}>
          Les rappels sont calculés par une tâche planifiée sur le serveur. Tant qu’elle n’est pas branchée, cette liste reste vide.
        </p>
        <Link href="/settings" className="card-link">Choisir mes rappels</Link>
      </div>
    </>
  );
}
