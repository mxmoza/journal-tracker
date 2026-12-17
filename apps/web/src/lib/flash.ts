/**
 * Messages après une action (« enregistré », « impossible… »).
 * Le texte ne passe jamais par l'adresse : le serveur le pose dans un cookie httpOnly,
 * et l'adresse ne porte qu'un identifiant aléatoire (?n=). Un lien piégé ne peut donc
 * rien faire afficher : sans le cookie posé par notre serveur, l'identifiant ne correspond à rien.
 */
import { cookies } from 'next/headers';

export const FLASH_COOKIE = 'lifeos-flash';
export const FLASH_PARAM = 'n';
const MAX_LEN = 400;
const ID_RE = /^[A-Za-z0-9_-]{16,32}$/;

export type FlashKind = 'saved' | 'error';
export interface Flash { id: string; kind: FlashKind; msg: string }
export interface Notice { saved?: string; error?: string }

export function newFlashId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function encodeFlash(f: Flash): string {
  return encodeURIComponent(JSON.stringify({ id: f.id, kind: f.kind, msg: f.msg.slice(0, MAX_LEN) }));
}

/** Rend le message seulement si le cookie est bien formé et que son identifiant est celui de l'adresse. */
export function matchFlash(raw: string | undefined, id: string | undefined): Notice {
  if (!raw || !id || !ID_RE.test(id)) return {};
  try {
    const f = JSON.parse(decodeURIComponent(raw)) as Partial<Flash>;
    if (f.id !== id || typeof f.msg !== 'string' || !f.msg) return {};
    if (f.kind === 'saved') return { saved: f.msg.slice(0, MAX_LEN) };
    if (f.kind === 'error') return { error: f.msg.slice(0, MAX_LEN) };
  } catch { /* cookie abîmé : rien à afficher */ }
  return {};
}

/** Retire de l'adresse les anciens paramètres de message, puis ajoute le nouvel identifiant. */
export function withFlashParam(path: string, id: string): string {
  const [base, query = ''] = path.split('?');
  const params = new URLSearchParams(query);
  for (const k of ['saved', 'error', FLASH_PARAM]) params.delete(k);
  params.set(FLASH_PARAM, id);
  return `${base}?${params.toString()}`;
}

/** À appeler dans une Server Action, juste avant redirect(). Renvoie l'adresse à suivre. */
export async function flashUrl(path: string, kind: FlashKind, msg: string): Promise<string> {
  const id = newFlashId();
  (await cookies()).set(FLASH_COOKIE, encodeFlash({ id, kind, msg }), {
    path: '/', maxAge: 120, sameSite: 'lax', httpOnly: true, secure: process.env.NODE_ENV === 'production',
  });
  return withFlashParam(path, id);
}

/** Lecture côté page : `await readFlash(searchParams.n)`. */
export async function readFlash(id: string | undefined): Promise<Notice> {
  return matchFlash((await cookies()).get(FLASH_COOKIE)?.value, id);
}
