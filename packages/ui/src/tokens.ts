/**
 * Système de design LIFE OS : une seule source pour le web et le mobile.
 * Palette neutre, un seul accent vert sombre, pas de dégradés.
 */
export const palette = {
  light: {
    bg: '#F7F7F5',
    surface: '#FFFFFF',
    surface2: '#F0F0ED',
    border: '#E3E3DF',
    text: '#1C1C1A',
    text2: '#5C5C57',
    text3: '#767670',
    accent: '#2F4A3F',
    onAccent: '#FFFFFF',
    positive: '#2D6A4D',
    negative: '#A3372C',
    warning: '#7F6119',
  },
  dark: {
    bg: '#121211',
    surface: '#1A1A19',
    surface2: '#242422',
    border: '#30302D',
    text: '#ECECEA',
    text2: '#A8A8A3',
    text3: '#8A8A84',
    accent: '#8FB5A2',
    onAccent: '#121211',
    positive: '#7CC19D',
    negative: '#E58E84',
    warning: '#D6B56B',
  },
} as const;

export type ColorName = keyof (typeof palette)['light'];
export type Mode = keyof typeof palette;
export type ThemePref = Mode | 'system';

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48 } as const;
export const radius = { sm: 6, md: 10, lg: 14, pill: 999 } as const;
export const font = {
  family: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  size: { xs: 12, sm: 13, md: 15, lg: 18, xl: 22, xxl: 28 },
  weight: { regular: '400', medium: '500', semibold: '600' },
} as const;

const kebab = (s: string) => s.replace(/[A-Z0-9]/g, (m) => `-${m.toLowerCase()}`);

function vars(mode: Mode): string {
  return Object.entries(palette[mode]).map(([k, v]) => `--${kebab(k)}:${v};`).join('');
}

/**
 * Variables CSS pour le web. Le thème suit l'attribut data-theme de <html> :
 * "light", "dark" ou "system" (suit le réglage de l'appareil).
 */
export function tokensToCss(): string {
  const base =
    Object.entries(space).map(([k, v]) => `--space-${k}:${v}px;`).join('') +
    Object.entries(radius).map(([k, v]) => `--radius-${k}:${v}px;`).join('') +
    Object.entries(font.size).map(([k, v]) => `--font-${k}:${v}px;`).join('') +
    `--font-family:${font.family};`;
  return [
    `:root{${base}${vars('light')}color-scheme:light;}`,
    `[data-theme="dark"]{${vars('dark')}color-scheme:dark;}`,
    `@media (prefers-color-scheme: dark){[data-theme="system"]{${vars('dark')}color-scheme:dark;}}`,
  ].join('\n');
}

export function resolveMode(pref: ThemePref, systemDark: boolean): Mode {
  return pref === 'system' ? (systemDark ? 'dark' : 'light') : pref;
}
