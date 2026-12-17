import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ColumnChart, Delta, Kpi, Observations, WeightLine } from '@/components/Analytics';

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, ' ');

describe('analytique web', () => {
  it('indicateur sans donnée : le dit, pas de zéro', () => {
    const t = text(renderToStaticMarkup(<Kpi id="x" label="Prières" value={null} />));
    expect(t).toContain('Pas de donnée sur cette période');
    expect(t).not.toMatch(/\b0\s?%/);
  });
  it('écart : seulement avec deux périodes, sens selon ce qui est mieux', () => {
    expect(renderToStaticMarkup(<Delta cur={0.8} prev={null} kind="pct" />)).toBe('');
    const up = renderToStaticMarkup(<Delta cur={0.8} prev={0.6} kind="pct" />);
    expect(up).toContain('pos');
    expect(text(up)).toContain('20 pts');
    expect(renderToStaticMarkup(<Delta cur={5000} prev={4000} kind="money" better="down" />)).toContain('neg');
  });
  it('colonnes : jour sans donnée distinct de zéro, tableau des chiffres', () => {
    const html = renderToStaticMarkup(<ColumnChart title="Prières" unit="Taux" max={1} points={[
      { label: '15 déc.', value: null, display: '' }, { label: '16 déc.', value: 0, display: '0 %' }, { label: '17 déc.', value: 1, display: '100 %' }]} />);
    expect(html).toContain('15 déc. : pas de donnée');
    expect(html).toContain('16 déc. : 0 %');
    expect(html).toContain('col-none');
    expect(text(html)).toContain('Voir les chiffres');
  });
  it('colonnes vides : message', () => {
    expect(text(renderToStaticMarkup(<ColumnChart title="x" unit="u" points={[{ label: 'a', value: null, display: '' }]} />))).toContain('Pas de donnée');
  });
  it('poids et observations', () => {
    expect(text(renderToStaticMarkup(<WeightLine weights={[]} />))).toContain('Aucune pesée');
    expect(renderToStaticMarkup(<WeightLine weights={[{ date: '2026-12-01', kg: 82 }, { date: '2026-12-15', kg: 81 }]} />)).toContain('<polyline');
    expect(text(renderToStaticMarkup(<Observations list={[]} />))).toContain('au moins 5 jours');
    const t = text(renderToStaticMarkup(<Observations list={[{ key: 'workout_mood', a: 4, b: 3.2, nA: 6, nB: 9 }]} />));
    expect(t).toContain('jours avec entraînement');
    expect(t).toContain('pas une preuve de cause');
  });
});
