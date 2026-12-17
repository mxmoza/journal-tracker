import { Platform } from 'react-native';
import { prepareHealthImport, type HealthSample, type HealthSource } from '@lifeos/core';
import { supabase } from './supabase';

/**
 * Lecture d'Apple Santé (iOS) ou de Health Connect (Android).
 *
 * ÉTAT : la chaîne d'import est prête (préparation, envoi à import_health_data, dédoublonnage),
 * mais la lecture sur le téléphone n'est PAS branchée : elle demande un module natif, donc une
 * build de développement (pas Expo Go). Voir docs/mobile.md pour les modules et la config à ajouter.
 * Tant que ce n'est pas fait, getHealthReader() le dit et rien n'est importé.
 */
export interface HealthReader {
  source: HealthSource;
  /** Autorisation de lire le poids et les séances ; false si refusée. */
  requestAccess(): Promise<boolean>;
  /** Mesures depuis une date (ISO 8601). */
  read(sinceIso: string): Promise<HealthSample[]>;
}

export type HealthAvailability =
  | { ok: true; source: HealthSource; reader: HealthReader }
  | { ok: false; source: HealthSource | null; reason: string };

export function getHealthReader(): HealthAvailability {
  if (Platform.OS === 'ios') {
    return { ok: false, source: 'healthkit', reason: 'La lecture d’Apple Santé arrive avec la build de l’app (module HealthKit à ajouter).' };
  }
  if (Platform.OS === 'android') {
    return { ok: false, source: 'health_connect', reason: 'La lecture de Health Connect arrive avec la build de l’app (module Health Connect à ajouter).' };
  }
  return { ok: false, source: null, reason: 'Synchro santé disponible seulement sur iPhone et Android.' };
}

export type SyncResult = { weigh_ins_saved: number; weigh_ins_kept_manual: number; workouts_added: number; workouts_updated: number; rejected: number };

/** Lit les 30 derniers jours (ou depuis la dernière synchro) et les envoie à la base. */
export async function syncHealth(reader: HealthReader, timeZone: string, lastSyncedAt: string | null): Promise<SyncResult> {
  if (!(await reader.requestAccess())) throw new Error('Accès refusé. Tu peux l’autoriser dans les réglages du téléphone.');
  const since = lastSyncedAt ?? new Date(Date.now() - 30 * 86400000).toISOString();
  const { payload, rejected } = prepareHealthImport(await reader.read(since), timeZone);
  const { data, error } = await supabase!.rpc('import_health_data', { p_source: reader.source, p_weigh_ins: payload.weigh_ins, p_workouts: payload.workouts });
  if (error) throw new Error(error.message);
  return { ...(data as Omit<SyncResult, 'rejected'>), rejected };
}
