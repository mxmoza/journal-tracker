'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { CURRENT_PHASE, MOBILE_PRIMARY, SECTIONS } from '@/lib/sections';
import { Icon } from './Icon';

const href = (slug: string) => `/${slug}`;

function isActive(path: string, slug: string) {
  return slug === '' ? path === '/' : path === href(slug) || path.startsWith(`${href(slug)}/`);
}

/** Barre latérale sur ordinateur, barre du bas avec « Plus » sur mobile. */
export function Nav() {
  const path = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const secondary = SECTIONS.filter((s) => !(MOBILE_PRIMARY as readonly string[]).includes(s.slug));

  return (
    <>
      <nav className="sidenav" aria-label="Navigation principale">
        <div className="brand">LIFE OS</div>
        {SECTIONS.map((s) => (
          <Link key={s.slug} href={href(s.slug)} aria-current={isActive(path, s.slug) ? 'page' : undefined}>
            <Icon name={s.icon} />
            <span>{s.label}</span>
            {s.phase > CURRENT_PHASE && <span className="soon" title={`Arrive à la phase ${s.phase}`}>bientôt</span>}
          </Link>
        ))}
      </nav>

      <nav className="tabbar" aria-label="Navigation principale">
        {MOBILE_PRIMARY.map((slug) => {
          const s = SECTIONS.find((x) => x.slug === slug)!;
          return (
            <Link key={slug} href={href(slug)} aria-current={isActive(path, slug) ? 'page' : undefined} onClick={() => setMoreOpen(false)}>
              <Icon name={s.icon} />
              <span>{s.short}</span>
            </Link>
          );
        })}
        <button type="button" aria-expanded={moreOpen} aria-controls="more-sheet" onClick={() => setMoreOpen((o) => !o)}
          className={secondary.some((s) => isActive(path, s.slug)) ? 'active' : undefined}>
          <Icon name="more" />
          <span>Plus</span>
        </button>
      </nav>

      {moreOpen && (
        <div className="sheet-backdrop" onClick={() => setMoreOpen(false)}>
          <div id="more-sheet" className="sheet" role="dialog" aria-label="Autres sections" onClick={(e) => e.stopPropagation()}>
            {secondary.map((s) => (
              <Link key={s.slug} href={href(s.slug)} onClick={() => setMoreOpen(false)}
                aria-current={isActive(path, s.slug) ? 'page' : undefined}>
                <Icon name={s.icon} />
                <span>{s.label}</span>
                {s.phase > CURRENT_PHASE && <span className="soon">bientôt</span>}
              </Link>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
