import type { ThemePref } from '@lifeos/ui';

export const THEME_COOKIE = 'lifeos-theme';
export function parseTheme(v: string | undefined | null): ThemePref {
  return v === 'light' || v === 'dark' ? v : 'system';
}
