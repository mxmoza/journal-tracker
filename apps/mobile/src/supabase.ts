import 'react-native-get-random-values';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { createClient } from '@supabase/supabase-js';
import { createEncryptedStorage } from './sessionStorage';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const isConfigured = !!url && !!key;

// La clé de chiffrement n'est lisible que téléphone déverrouillé, et ne part pas dans les sauvegardes vers un autre appareil.
const secrets = {
  getItemAsync: (k: string) => SecureStore.getItemAsync(k, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  setItemAsync: (k: string, v: string) => SecureStore.setItemAsync(k, v, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  deleteItemAsync: (k: string) => SecureStore.deleteItemAsync(k, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
};
const storage = createEncryptedStorage(AsyncStorage, secrets, (n) => crypto.getRandomValues(new Uint8Array(n)));

// Même backend que le web : la RLS protège les données, la clé publique seule ne donne accès à rien.
export const supabase = isConfigured
  ? createClient(url!, key!, {
      auth: { storage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
    })
  : null;
