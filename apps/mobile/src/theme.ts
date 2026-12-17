import { StyleSheet } from 'react-native';
import { font, palette, radius, type ColorName } from '@lifeos/ui';

export type Colors = Record<ColorName | 'muted', string>;

// Mêmes couleurs que le web : une seule source dans @lifeos/ui
export const light: Colors = { ...palette.light, muted: palette.light.text2 };
export const dark: Colors = { ...palette.dark, muted: palette.dark.text2 };

export const s = StyleSheet.create({
  root: { flex: 1, padding: 24 },
  title: { fontSize: font.size.xl, fontWeight: '600', marginBottom: 12 },
  tabbar: { flexDirection: 'row', borderTopWidth: 1, paddingTop: 8, marginHorizontal: -24, paddingHorizontal: 8 },
  tabItem: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 6, minHeight: 44 },
  brand: { fontSize: 13, letterSpacing: 1.2, fontWeight: '600', marginVertical: 24 },
  input: { borderWidth: 1, borderRadius: 8, padding: 12, fontSize: 16 },
  button: { borderRadius: 8, padding: 14, alignItems: 'center' },
  card: { borderWidth: 1, borderRadius: radius.md, padding: 18 },
  label: { fontSize: font.size.xs, letterSpacing: 0.8 },
  value: { fontSize: font.size.xxl, fontWeight: '600', marginTop: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 14 },
});
