import { formatCAD } from '@lifeos/core';

export const money = (cents: number) => formatCAD(cents, 'fr-CA');
export const pct = (r: number) => `${Math.round(r * 100)} %`;

/** Date AAAA-MM-JJ lue comme date locale (sans décalage de fuseau). */
export function longDate(iso: string) {
  return new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));
}
export function shortDate(iso: string) {
  return new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));
}
export function weekdayInitial(iso: string) {
  return new Intl.DateTimeFormat('fr-CA', { weekday: 'narrow', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));
}
