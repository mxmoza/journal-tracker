import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

export const str = (f: FormData, k: string) => String(f.get(k) ?? '');
export const firstIssue = (e: { issues: { message: string }[] }, d: string) => e.issues[0]?.message ?? d;

/** Retour à la page d'origine (champ caché « back »), limité au préfixe de la section. */
export function backTo(f: FormData, prefix: string, key: 'saved' | 'error', msg: string): never {
  const raw = str(f, 'back');
  const path = raw.startsWith(prefix) && !raw.includes('//') ? raw : prefix;
  const clean = path.replace(/([?&])(saved|error)=[^&]*/g, '$1').replace(/[?&]+$/, '').replace('?&', '?');
  revalidatePath(prefix, 'layout');
  revalidatePath('/');
  revalidatePath('/calendar');
  redirect(`${clean}${clean.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(msg)}`);
}
