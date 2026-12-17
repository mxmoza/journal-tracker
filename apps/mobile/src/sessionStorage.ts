/**
 * Stockage chiffré de la session Supabase.
 *
 * SecureStore (Keychain iOS, Keystore Android) limite la taille d'une valeur, trop petite pour une session.
 * On y garde donc seulement une clé AES-256, neuve à chaque écriture ; la session chiffrée (AES-CTR)
 * va dans AsyncStorage. Sans la clé du trousseau, le contenu d'AsyncStorage est illisible.
 */
import * as aesjs from 'aes-js';

export interface KeyValue {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}
export interface Secrets {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

/** Préfixe des valeurs chiffrées : distingue une ancienne session en clair (avant chiffrement) d'une session chiffrée. */
const PREFIX = 'enc1:';
const SECRET_KEY_RE = /^[\w.-]+$/;

export function createEncryptedStorage(kv: KeyValue, secrets: Secrets, random: (n: number) => Uint8Array) {
  const secretName = (key: string) => {
    // SecureStore n'accepte que lettres, chiffres, « . », « - » et « _ ».
    const name = `${key}.key`;
    if (!SECRET_KEY_RE.test(name)) throw new Error('Nom de clé de session invalide');
    return name;
  };

  return {
    async getItem(key: string): Promise<string | null> {
      const stored = await kv.getItem(key);
      if (!stored) return null;
      const hexKey = stored.startsWith(PREFIX) ? await secrets.getItemAsync(secretName(key)) : null;
      if (!hexKey) {
        // Session en clair laissée par une ancienne version, ou clé perdue : on efface, il faudra se reconnecter.
        await kv.removeItem(key);
        return null;
      }
      try {
        const cipher = new aesjs.ModeOfOperation.ctr(aesjs.utils.hex.toBytes(hexKey), new aesjs.Counter(1));
        const text = aesjs.utils.utf8.fromBytes(cipher.decrypt(aesjs.utils.hex.toBytes(stored.slice(PREFIX.length))));
        JSON.parse(text); // une session Supabase est du JSON : sinon la valeur a été abîmée
        return text;
      } catch {
        await kv.removeItem(key);
        await secrets.deleteItemAsync(secretName(key));
        return null;
      }
    },

    async setItem(key: string, value: string): Promise<void> {
      // Clé neuve à chaque écriture : le compteur CTR peut partir de 1 sans jamais réutiliser un flux de chiffrement.
      const k = random(32);
      const cipher = new aesjs.ModeOfOperation.ctr(k, new aesjs.Counter(1));
      const encrypted = aesjs.utils.hex.fromBytes(cipher.encrypt(aesjs.utils.utf8.toBytes(value)));
      await secrets.setItemAsync(secretName(key), aesjs.utils.hex.fromBytes(k));
      await kv.setItem(key, PREFIX + encrypted);
    },

    async removeItem(key: string): Promise<void> {
      await kv.removeItem(key);
      await secrets.deleteItemAsync(secretName(key));
    },
  };
}
