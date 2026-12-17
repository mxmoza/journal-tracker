// Logique pure de l'envoi des rappels (sans réseau ni Deno), testée par vitest
// dans packages/core/test/notify-plan.test.ts et utilisée par la fonction « notify ».

/** Une ligne renvoyée par public.pending_deliveries. */
export type PendingDelivery = {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  email: string | null;
  push_tokens: string[] | null;
};

export type EmailMessage = { id: string; to: string; subject: string; text: string };
export type PushMessage = { to: string; title: string; body: string; sound: 'default'; data: { id: string; link: string | null } };

/** Les messages à envoyer, par canal. L'adresse du site sert à faire un lien absolu dans le courriel. */
export function planDeliveries(pending: PendingDelivery[], siteUrl: string | null) {
  const base = siteUrl ? siteUrl.replace(/\/+$/, '') : null;
  const emails: EmailMessage[] = [];
  const pushes: PushMessage[] = [];
  for (const n of pending) {
    if (n.email) {
      const link = base && n.link ? `\n\nOuvrir LIFE OS : ${base}${n.link}` : '';
      emails.push({ id: n.id, to: n.email, subject: `LIFE OS · ${n.title}`, text: `${n.body}${link}\n\nPour changer ces rappels : Réglages dans LIFE OS.` });
    }
    for (const token of n.push_tokens ?? []) {
      pushes.push({ to: token, title: n.title, body: n.body, sound: 'default', data: { id: n.id, link: n.link } });
    }
  }
  return { emails, pushes };
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Ticket renvoyé par le service push d'Expo, un par message, dans le même ordre. */
export type PushTicket = { status: 'ok' | 'error'; id?: string; message?: string; details?: { error?: string } };

/**
 * Lit les tickets : un rappel est noté envoyé dès qu'un de ses appareils l'a accepté ;
 * un jeton refusé parce que l'appareil n'est plus inscrit est à oublier.
 */
export function readPushTickets(messages: PushMessage[], tickets: PushTicket[]) {
  const sent = new Set<string>();
  const badTokens = new Set<string>();
  messages.forEach((m, i) => {
    const t = tickets[i];
    if (!t) return;
    if (t.status === 'ok') sent.add(m.data.id);
    else if (t.details?.error === 'DeviceNotRegistered') badTokens.add(m.to);
  });
  return { sentIds: [...sent], badTokens: [...badTokens] };
}

/** Ce qui manque pour chaque canal, d'après les variables d'environnement. */
export function missingConfig(env: (key: string) => string | undefined) {
  const email = ['RESEND_API_KEY', 'NOTIFY_FROM_EMAIL'].filter((k) => !env(k));
  return { email, push: [] as string[] };
}
