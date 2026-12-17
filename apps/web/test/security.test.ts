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
