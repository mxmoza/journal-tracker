import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="auth">
      <h1>Page introuvable</h1>
      <p className="muted">Cette adresse ne correspond à aucune section.</p>
      <Link href="/">Retour à l’aperçu</Link>
    </main>
  );
}
