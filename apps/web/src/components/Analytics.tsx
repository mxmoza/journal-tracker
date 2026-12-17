import type { AnalyticsModel, Observation } from '@lifeos/core';
import { money, pct } from '@/lib/format';

const nf = (n: number, d = 1) => new Intl.NumberFormat('fr-CA', { maximumFractionDigits: d }).format(n);

/** Écart affiché à côté d'un indicateur : seulement si les deux périodes ont des données. */
export function Delta({ cur, prev, kind, better = 'up' }: { cur: number | null; prev: number | null | undefined; kind: 'pct' | 'num' | 'money'; better?: 'up' | 'down' }) {
  if (cur === null || prev === null || prev === undefined) return null;
  const d = cur - prev;
  if (Math.abs(d) < 1e-9) return <span className="faint">pareil qu’avant</span>;
  const txt = kind === 'pct' ? `${Math.round(Math.abs(d) * 100)} pts` : kind === 'money' ? money(Math.abs(d)) : nf(Math.abs(d));
  const good = (d > 0) === (better === 'up');
  return <span className={good ? 'pos' : 'neg'}>{d > 0 ? '▲' : '▼'} {txt} <span className="faint">vs période précédente</span></span>;
}

export function Kpi({ id, label, value, sub, children }: { id: string; label: string; value: string | null; sub?: string; children?: React.ReactNode }) {
  return (
    <article className="card span-3" aria-labelledby={id}>
      <h2 id={id}>{label}</h2>
      {value === null ? <p className="empty">Pas de donnée sur cette période.</p> : <>
        <div className="value">{value}</div>
        {sub && <div className="sub">{sub}</div>}
        {children && <div className="sub">{children}</div>}
      </>}
    </article>
  );
}

export interface Point { label: string; value: number | null; display: string }
/** Colonnes d'une seule série ; un jour sans donnée est marqué comme tel, pas comme 0. */
export function ColumnChart({ title, points, max, unit }: { title: string; points: Point[]; max?: number; unit: string }) {
  const known = points.filter((p) => p.value !== null);
  if (known.length === 0) return <p className="empty">Pas de donnée sur cette période.</p>;
  const top = max ?? Math.max(...known.map((p) => p.value!), 1);
  const step = Math.ceil(points.length / 8);
  return (
    <figure className="colchart" style={{ margin: 0 }}>
      <div className="cols" role="img" aria-label={`${title}, ${known.length} points avec données`}>
        {points.map((p, i) => (
          <div key={i} className="col" tabIndex={0} aria-label={`${p.label} : ${p.value === null ? 'pas de donnée' : p.display}`}>
            {p.value === null ? <span className="col-none" /> : <span className="col-bar" style={{ height: `${Math.max(p.value / top, p.value > 0 ? 0.02 : 0) * 100}%` }} />}
            <span className="col-tip" role="tooltip">{p.label}<br /><strong>{p.value === null ? 'Pas de donnée' : p.display}</strong></span>
          </div>
        ))}
      </div>
      <div className="col-axis" aria-hidden="true">
        {points.map((p, i) => <span key={i}>{i % step === 0 ? p.label : ''}</span>)}
      </div>
      <details className="col-table">
        <summary>Voir les chiffres</summary>
        <table className="months-table">
          <caption className="sr-only">{title}</caption>
          <thead><tr><th scope="col">Période</th><th scope="col">{unit}</th></tr></thead>
          <tbody>{points.map((p, i) => <tr key={i}><th scope="row">{p.label}</th><td className="num">{p.value === null ? '—' : p.display}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}

/** Courbe du poids : une seule série, points marqués, tableau en dessous. */
export function WeightLine({ weights }: { weights: AnalyticsModel['weights'] }) {
  if (weights.length === 0) return <p className="empty">Aucune pesée sur cette période.</p>;
  const W = 600, H = 140, pad = 12;
  const t0 = Date.parse(weights[0]!.date), t1 = Date.parse(weights.at(-1)!.date);
  const lo = Math.min(...weights.map((w) => w.kg)) - 0.5, hi = Math.max(...weights.map((w) => w.kg)) + 0.5;
  const x = (d: string) => (t1 === t0 ? W / 2 : pad + ((Date.parse(d) - t0) / (t1 - t0)) * (W - 2 * pad));
  const y = (kg: number) => pad + (1 - (kg - lo) / (hi - lo)) * (H - 2 * pad);
  return (
    <figure style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={`Poids de ${nf(weights[0]!.kg)} à ${nf(weights.at(-1)!.kg)} kg`} style={{ overflow: 'visible' }}>
        <polyline fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" points={weights.map((w) => `${x(w.date)},${y(w.kg)}`).join(' ')} />
        {weights.map((w) => (
          <circle key={w.date} cx={x(w.date)} cy={y(w.kg)} r={4} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2}>
            <title>{`${w.date} : ${nf(w.kg)} kg`}</title>
          </circle>
        ))}
      </svg>
      <details className="col-table"><summary>Voir les pesées</summary>
        <table className="months-table"><caption className="sr-only">Pesées</caption>
          <thead><tr><th scope="col">Date</th><th scope="col">kg</th></tr></thead>
          <tbody>{weights.map((w) => <tr key={w.date}><th scope="row">{w.date}</th><td className="num">{nf(w.kg)}</td></tr>)}</tbody></table>
      </details>
    </figure>
  );
}

const OBS_TEXT: Record<Observation['key'], [string, string]> = {
  workout_mood: ['les jours avec entraînement', 'les jours sans'],
  sleep_mood: ['après 7 h de sommeil ou plus', 'après moins de 7 h'],
  prayers_mood: ['le lendemain des 5 prières', 'le lendemain d’un jour incomplet'],
};
export function Observations({ list }: { list: Observation[] }) {
  if (list.length === 0) return <p className="empty">Il faut au moins 5 jours de chaque côté pour comparer. Continue tes bilans du matin.</p>;
  return (
    <ul className="rows">{list.map((o) => (
      <li key={o.key}><span>Humeur moyenne {OBS_TEXT[o.key][0]} : <strong>{nf(o.a)}/5</strong>, contre {nf(o.b)}/5 {OBS_TEXT[o.key][1]}.<br />
        <span className="faint">Sur {o.nA} et {o.nB} jours. C’est une tendance dans tes données, pas une preuve de cause.</span></span></li>
    ))}</ul>
  );
}

export { nf, pct };
