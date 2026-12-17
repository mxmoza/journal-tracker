import { notFound } from 'next/navigation';
import { SECTIONS } from '@/lib/sections';

/** Sections pas encore construites : on le dit clairement, sans écran factice. */
export default async function SectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const s = SECTIONS.find((x) => x.slug === section && x.slug !== '' && x.slug !== 'settings');
  if (!s) notFound();
  return (
    <>
      <div className="page-head"><h1>{s.label}</h1></div>
      <div className="card">
        <p className="muted" style={{ margin: 0 }}>Cette section arrive à la phase {s.phase}. Rien n’est affiché ici tant qu’elle n’enregistre pas de vraies données.</p>
      </div>
    </>
  );
}
