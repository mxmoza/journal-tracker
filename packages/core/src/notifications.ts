/** Rappels : libellés et rappels locaux du téléphone. Le calcul des rappels dus est fait en base. */

export const NOTIFICATION_KINDS = [
  'morning_checkin', 'evening_checkin', 'tasks_due', 'task_reminder',
  'bill_due', 'budget_over', 'goal_deadline', 'weekly_report', 'monthly_report',
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export const NOTIFICATION_LABEL: Record<NotificationKind, string> = {
  morning_checkin: 'Bilan du matin',
  evening_checkin: 'Bilan du soir',
  tasks_due: 'Tâches',
  task_reminder: 'Rappel de tâche',
  bill_due: 'Paiement',
  budget_over: 'Budget',
  goal_deadline: 'Objectif',
  weekly_report: 'Rapport de la semaine',
  monthly_report: 'Rapport du mois',
};

export type NotificationRow = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  link: string | null;
  created_at: string;
  read_at: string | null;
};

/** Lien interne seulement : tout autre lien est ignoré. */
export function safeLink(link: string | null): string | null {
  return link && /^\/[a-z]/.test(link) && !link.startsWith('//') ? link : null;
}

export type ReminderPrefs = {
  morning_time: string; // HH:MM ou HH:MM:SS
  evening_time: string;
  morning_enabled: boolean;
  evening_enabled: boolean;
};

export type LocalReminder = { id: 'morning' | 'evening'; hour: number; minute: number; title: string; body: string };

/** Rappels quotidiens programmés sur le téléphone, d'après les heures choisies dans les réglages. */
export function localReminders(p: ReminderPrefs): LocalReminder[] {
  const hm = (t: string) => {
    const [h, m] = t.split(':').map(Number);
    return { hour: h ?? 0, minute: m ?? 0 };
  };
  const out: LocalReminder[] = [];
  if (p.morning_enabled) out.push({ id: 'morning', ...hm(p.morning_time), title: 'Bilan du matin', body: 'Prends une minute pour ton bilan du matin.' });
  if (p.evening_enabled) out.push({ id: 'evening', ...hm(p.evening_time), title: 'Bilan du soir', body: 'Prends quelques minutes pour ton bilan du soir.' });
  return out;
}
