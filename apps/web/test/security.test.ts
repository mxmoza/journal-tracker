import { describe, expect, it } from 'vitest';
import { buildCsp, isSameOrigin, loginErrorMessage, newNonce, siteOrigin } from '../src/lib/security';

describe('politique de contenu (CSP)', () => {
  it('ne permet que nos scripts marqués par le nonce', () => {
    const csp = buildCsp('abc123');
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain('upgrade-insecure-requests');
  });
  it('assouplit seulement ce que le mode développement exige', () => {
    const csp = buildCsp('n', true);
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).not.toContain('upgrade-insecure-requests');
  });
  it('donne un nonce différent à chaque page', () => {
    const a = newNonce(), b = newNonce();
    expect(a).not.toBe(b);
    expect(atob(a)).toHaveLength(16);
  });
});

describe('page de connexion', () => {
  it("n'affiche que des messages connus", () => {
    expect(loginErrorMessage('link')).toMatch(/Lien expiré/);
    expect(loginErrorMessage('Ton compte est bloqué, appelle le 555')).toBeNull();
    expect(loginErrorMessage('toString')).toBeNull();
    expect(loginErrorMessage(undefined)).toBeNull();
  });
  it("utilise l'adresse officielle du site pour le lien de connexion", () => {
    expect(siteOrigin('https://lifeos.app/chemin', 'https://pirate.example')).toBe('https://lifeos.app');
    expect(siteOrigin(undefined, 'http://localhost:3000')).toBe('http://localhost:3000');
    expect(siteOrigin('pas une adresse', 'http://localhost:3000')).toBe('http://localhost:3000');
  });
});

describe('protection contre les requêtes venues d’un autre site', () => {
  it('accepte seulement la même origine', () => {
    expect(isSameOrigin('https://lifeos.app/auth/signout', 'https://lifeos.app')).toBe(true);
    expect(isSameOrigin('https://lifeos.app/auth/signout', 'https://evil.example')).toBe(false);
    expect(isSameOrigin('https://lifeos.app/auth/signout', null)).toBe(false);
    expect(isSameOrigin('https://lifeos.app/auth/signout', 'null')).toBe(false);
  });
});

describe('messages après une action (flash)', () => {
  it("n'affiche un message que si le cookie posé par le serveur porte l'identifiant de l'adresse", async () => {
    const { encodeFlash, matchFlash, newFlashId } = await import('../src/lib/flash');
    const id = newFlashId();
    const cookie = encodeFlash({ id, kind: 'error', msg: 'Enregistrement impossible.' });
    expect(matchFlash(cookie, id)).toEqual({ error: 'Enregistrement impossible.' });
    expect(matchFlash(cookie, newFlashId())).toEqual({});
    expect(matchFlash(undefined, id)).toEqual({});
    expect(matchFlash(cookie, undefined)).toEqual({});
  });
  it('ignore un texte glissé dans l’adresse ou un cookie abîmé', async () => {
    const { encodeFlash, matchFlash } = await import('../src/lib/flash');
    const cookie = encodeFlash({ id: 'abcdefghijklmnop', kind: 'saved', msg: 'ok' });
    expect(matchFlash(cookie, 'Ton compte est bloqué, appelle le 555')).toEqual({});
    expect(matchFlash('%7Bpas-du-json', 'abcdefghijklmnop')).toEqual({});
    expect(matchFlash(encodeURIComponent(JSON.stringify({ id: 'abcdefghijklmnop', kind: 'autre', msg: 'x' })), 'abcdefghijklmnop')).toEqual({});
  });
  it('retire les anciens paramètres de message de l’adresse de retour', async () => {
    const { withFlashParam } = await import('../src/lib/flash');
    expect(withFlashParam('/finance/transactions?month=2026-12&error=Piège&saved=x&n=old', 'abcdefghijklmnop'))
      .toBe('/finance/transactions?month=2026-12&n=abcdefghijklmnop');
    expect(withFlashParam('/goals', 'abcdefghijklmnop')).toBe('/goals?n=abcdefghijklmnop');
  });
  it('ne renvoie que dans la section demandée', async () => {
    const { safeBack } = await import('../src/lib/actions');
    expect(safeBack('/health?days=30', '/health')).toBe('/health?days=30');
    expect(safeBack('https://evil.example/health', '/health')).toBe('/health');
    expect(safeBack('/health//evil.example', '/health')).toBe('/health');
    expect(safeBack('/health\\evil', '/health')).toBe('/health');
  });
});
