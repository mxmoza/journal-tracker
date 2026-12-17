import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createEncryptedStorage } from '../src/sessionStorage';

function stores() {
  const kv = new Map<string, string>(), sec = new Map<string, string>();
  const storage = createEncryptedStorage(
    { getItem: async (k) => kv.get(k) ?? null, setItem: async (k, v) => { kv.set(k, v); }, removeItem: async (k) => { kv.delete(k); } },
    { getItemAsync: async (k) => sec.get(k) ?? null, setItemAsync: async (k, v) => { sec.set(k, v); }, deleteItemAsync: async (k) => { sec.delete(k); } },
    (n) => new Uint8Array(randomBytes(n)),
  );
  return { kv, sec, storage };
}
const KEY = 'sb-abc-auth-token';
const session = JSON.stringify({ access_token: 'jwt.secret.token', refresh_token: 'r3fr3sh', user: { email: 'a@b.c' } });

describe('session mobile chiffrée', () => {
  it('relit la session écrite, sans jamais la laisser en clair dans AsyncStorage', async () => {
    const { kv, sec, storage } = stores();
    await storage.setItem(KEY, session);
    expect(kv.get(KEY)).toMatch(/^enc1:[0-9a-f]+$/);
    expect(kv.get(KEY)).not.toContain('jwt');
    expect(sec.get(`${KEY}.key`)).toMatch(/^[0-9a-f]{64}$/);
    expect(await storage.getItem(KEY)).toBe(session);
  });
  it('change de clé à chaque écriture', async () => {
    const { kv, sec, storage } = stores();
    await storage.setItem(KEY, session); const a = [kv.get(KEY), sec.get(`${KEY}.key`)];
    await storage.setItem(KEY, session);
    expect(kv.get(KEY)).not.toBe(a[0]);
    expect(sec.get(`${KEY}.key`)).not.toBe(a[1]);
  });
  it('efface une ancienne session en clair au lieu de la reprendre', async () => {
    const { kv, storage } = stores();
    kv.set(KEY, session);
    expect(await storage.getItem(KEY)).toBeNull();
    expect(kv.has(KEY)).toBe(false);
  });
  it('ne rend rien si la clé du trousseau manque ou ne correspond pas', async () => {
    const { kv, sec, storage } = stores();
    await storage.setItem(KEY, session);
    sec.set(`${KEY}.key`, '00'.repeat(32));
    expect(await storage.getItem(KEY)).toBeNull();
    expect(kv.has(KEY)).toBe(false);
    expect(sec.has(`${KEY}.key`)).toBe(false);
  });
  it('supprime la session et sa clé à la déconnexion', async () => {
    const { kv, sec, storage } = stores();
    await storage.setItem(KEY, session);
    await storage.removeItem(KEY);
    expect(kv.size + sec.size).toBe(0);
  });
});
