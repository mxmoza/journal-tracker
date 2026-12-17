import Link from 'next/link';
import { NOTIFICATION_LABEL, safeLink, type NotificationRow } from '@lifeos/core';

const when = (iso: string, tz: string) =>
  new Intl.DateTimeFormat('fr-CA', { timeZone: tz, day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

/** Liste des rappels, du plus récent au plus ancien. */
export function NotificationList({ rows, tz, markRead }: { rows: NotificationRow[]; tz: string; markRead: (f: FormData) => Promise<void> }) {
  if (rows.length === 0) {
    return <p className="muted" style={{ margin: 0 }}>Aucun rappel pour l’instant.</p>;
  }
  return (
    <ul className="notif-list">
      {rows.map((n) => {
        const link = safeLink(n.link);
        return (
          <li key={n.id} className={n.read_at ? 'notif read' : 'notif'}>
            <div className="notif-main">
              <span className="notif-kind">{NOTIFICATION_LABEL[n.kind] ?? n.kind}{!n.read_at && <span className="notif-dot" aria-label="non lu" />}</span>
              <strong>{n.title}</strong>
              <span>{n.body}</span>
              <span className="faint" style={{ fontSize: 'var(--font-xs)' }}>{when(n.created_at, tz)}</span>
            </div>
            <div className="notif-actions">
              {link && <Link href={link} className="card-link">Ouvrir</Link>}
              {!n.read_at && (
                <form action={markRead}>
                  <input type="hidden" name="id" value={n.id} />
                  <input type="hidden" name="back" value="/notifications" />
                  <button className="ghost small" type="submit">Marquer lu</button>
                </form>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
