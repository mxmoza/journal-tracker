import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="auth">
      <h1>Pas encore construit</h1>
      <p className="muted">Cette section arrive dans une prochaine phase.</p>
      <Link href="/">Retour à l’aperçu</Link>
    </main>
  );
}
