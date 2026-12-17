/** Règles de sécurité du site web, gardées pures pour être testées. */

/** Politique de sécurité du contenu : seuls nos scripts, marqués par un nonce unique à chaque page, peuvent s'exécuter. */
export function buildCsp(nonce: string, isDev = false): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    // Les attributs style de React (barres de progression, graphiques) exigent 'unsafe-inline' pour les styles seulement.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src 'self'${isDev ? ' ws: wss:' : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}

export function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

/** Messages de la page de connexion : l'adresse ne porte qu'un code, jamais un texte affiché tel quel. */
export const LOGIN_ERRORS = {
  email: 'Courriel invalide.',
  rate: 'Trop de demandes. Réessaie dans quelques minutes.',
  send: 'Envoi impossible pour le moment. Réessaie plus tard.',
  link: 'Lien expiré ou invalide. Demande un nouveau lien.',
} as const;
export type LoginError = keyof typeof LOGIN_ERRORS;

export function loginErrorMessage(code: string | undefined): string | null {
  return code && Object.hasOwn(LOGIN_ERRORS, code) ? LOGIN_ERRORS[code as LoginError] : null;
}

/** Une requête qui modifie quelque chose doit venir de notre propre site (protection CSRF des routes POST). */
export function isSameOrigin(requestUrl: string, originHeader: string | null): boolean {
  if (!originHeader) return false;
  try {
    return new URL(originHeader).origin === new URL(requestUrl).origin;
  } catch {
    return false;
  }
}

/** Adresse de retour du lien de connexion : l'adresse officielle du site si elle est définie, sinon l'origine de la requête. */
export function siteOrigin(configured: string | undefined, requestOrigin: string | null): string {
  if (configured) {
    try { return new URL(configured).origin; } catch { /* valeur invalide : on ignore */ }
  }
  return requestOrigin ?? '';
}
