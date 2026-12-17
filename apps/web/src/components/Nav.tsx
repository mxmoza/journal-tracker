import Link from 'next/link';

// Les sections arrivent phase par phase ; celles qui ne sont pas construites le disent.
const ITEMS = [
  { href: '/', label: 'Aperçu', phase: 1 },
  { href: '/daily', label: 'Suivi quotidien', phase: 2 },
  { href: '/finance', label: 'Finances', phase: 3 },
  { href: '/health', label: 'Santé', phase: 4 },
  { href: '/productivity', label: 'Productivité', phase: 4 },
  { href: '/goals', label: 'Objectifs', phase: 4 },
  { href: '/analytics', label: 'Analytique', phase: 5 },
  { href: '/calendar', label: 'Calendrier', phase: 4 },
  { href: '/settings', label: 'Paramètres', phase: 1 },
];

export function Nav({ current }: { current: string }) {
  return (
    <nav className="nav" aria-label="Navigation principale">
      <div className="brand">LIFE OS</div>
      {ITEMS.map((i) => (
        <Link key={i.href} href={i.href} aria-current={current === i.href ? 'page' : undefined}>
          {i.label}
          {i.phase > 1 && <span className="soon">phase {i.phase}</span>}
        </Link>
      ))}
    </nav>
  );
}
