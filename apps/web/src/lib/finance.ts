import { redirect } from 'next/navigation';
import { dailyContext } from '@/lib/daily';

/** Client, utilisateur et date du jour pour les pages Finances. */
export async function financeContext() {
  const ctx = await dailyContext();
  const { data } = await ctx.supabase.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) redirect('/login');
  return { ...ctx, uid };
}

/** Mois AAAA-MM demandé, sinon le mois courant ; jamais après le mois courant. */
export function monthParam(s: string | undefined, today: string) {
  const cur = today.slice(0, 7);
  return s && /^\d{4}-(0[1-9]|1[0-2])$/.test(s) && s <= cur ? s : cur;
}
export function shiftMonth(m: string, delta: number) {
  const [y, mo] = m.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, mo - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}
export function monthLabel(m: string) {
  return new Intl.DateTimeFormat('fr-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-01T12:00:00Z`));
}
