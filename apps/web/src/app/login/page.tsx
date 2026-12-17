import { isSupabaseConfigured } from '@/lib/supabase/env';
import { sendMagicLink } from './actions';
import { loginErrorMessage } from '@/lib/security';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string; deleted?: string }> }) {
  const { sent, error: code, deleted } = await searchParams;
  const error = loginErrorMessage(code);
  return (
    <main className="auth">
      <h1>LIFE OS</h1>
      <p className="muted">Connexion par lien envoyé à ton courriel. Aucun mot de passe stocké.</p>
      {!isSupabaseConfigured() && (
        <p className="notice">Supabase n’est pas encore connecté. Renseigne les clés du projet dans apps/web/.env.local.</p>
      )}
      <form action={sendMagicLink} style={{ display: 'grid', gap: 10, marginTop: 20 }}>
        <label htmlFor="email" className="muted">Courriel</label>
        <input id="email" name="email" type="email" required autoComplete="email" />
        <button type="submit">Recevoir le lien</button>
      </form>
      {deleted && <p className="notice" role="status">Ton compte et toutes tes données ont été supprimés.</p>}
      {sent && <p className="notice">Lien envoyé. Ouvre-le depuis ce même navigateur.</p>}
      {error && <p className="notice" role="alert">{error}</p>}
    </main>
  );
}
