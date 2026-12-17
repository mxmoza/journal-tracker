import { describe, expect, it } from 'vitest';
import { contrast, palette, resolveMode, tokensToCss } from '../src';

describe('palette', () => {
  for (const mode of ['light', 'dark'] as const) {
    const p = palette[mode];
    it(`${mode} : le texte est lisible (WCAG AA)`, () => {
      for (const bg of [p.bg, p.surface, p.surface2]) {
        expect(contrast(p.text, bg)).toBeGreaterThanOrEqual(7);
        expect(contrast(p.text2, bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(p.text3, bg)).toBeGreaterThanOrEqual(3);
      }
      for (const c of [p.positive, p.negative, p.warning, p.accent]) expect(contrast(c, p.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.onAccent, p.accent)).toBeGreaterThanOrEqual(4.5);
    });
  }
  it('les deux modes ont les mêmes couleurs nommées', () => {
    expect(Object.keys(palette.dark).sort()).toEqual(Object.keys(palette.light).sort());
  });
});

describe('css', () => {
  it('produit les variables et les trois thèmes', () => {
    const css = tokensToCss();
    expect(css).toContain('--surface-2:#F0F0ED');
    expect(css).toContain('--text-3:');
    expect(css).toContain('[data-theme="dark"]');
    expect(css).toContain('[data-theme="system"]');
    expect(css).toContain('--space-4:16px');
  });
  it('résout le thème système', () => {
    expect(resolveMode('system', true)).toBe('dark');
    expect(resolveMode('light', true)).toBe('light');
  });
});
