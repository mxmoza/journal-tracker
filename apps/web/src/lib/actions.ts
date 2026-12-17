import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { flashUrl } from './flash';

export const str = (f: FormData, k: string) => String(f.get(k) ?? '');
export const firstIssue = (e: { issues: { message: string }[] }, d: string) => e.issues[0]?.message ?? d;

/** Chemin de retour sûr : le champ caché « back » s'il reste dans la section, sinon la section elle-même. */
export function safeBack(raw: string, prefix: string): string {
  return raw.startsWith(prefix) && !raw.includes('//') && !raw.includes('\\') ? raw : prefix;
}

/** Retour à la page d'origine (champ caché « back »), limité au préfixe de la section, avec un message flash. */
export async function backTo(f: FormData, prefix: string, key: 'saved' | 'error', msg: string): Promise<never> {
  const path = safeBack(str(f, 'back'), prefix);
  revalidatePath(prefix, 'layout');
  revalidatePath('/');
  revalidatePath('/calendar');
  redirect(await flashUrl(path, key, msg));
}
