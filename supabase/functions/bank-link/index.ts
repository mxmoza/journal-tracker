// Edge Function « bank-link » : point d'entrée de la synchronisation bancaire.
//
// ÉTAT : préparée, PAS branchée. Sans clés d'agrégateur, elle répond 501 et dit ce qui manque.
//
// Principe de sécurité (à garder) :
// - L'utilisateur se connecte à sa banque dans le widget de l'agrégateur (Flinks Connect ou Plaid Link).
//   Ses identifiants bancaires ne transitent JAMAIS par LIFE OS ni par cette fonction.
// - L'agrégateur renvoie un jeton (loginId Flinks / access_token Plaid). Cette fonction, avec la clé
//   service_role, le range dans Supabase Vault et n'écrit dans bank_connections que l'id du secret.
// - Les comptes et transactions synchronisés arrivent avec source = 'sync' et un external_id stable,
//   donc les mêmes règles de doublons et de propriétaire que la saisie manuelle s'appliquent.
//
// Reste à connecter (voir docs/bank-sync.md) :
//   1. Un compte Flinks (banques canadiennes) ou Plaid (Canada), et ses clés en secrets de fonction.
//   2. L'adaptateur du fournisseur choisi : startLink, exchange, fetchAccounts, fetchTransactions.
//   3. Une tâche planifiée qui appelle « sync » chaque nuit.
import { createClient } from 'npm:@supabase/supabase-js@2';

type Provider = 'flinks' | 'plaid';
const REQUIRED: Record<Provider, string[]> = {
  flinks: ['FLINKS_INSTANCE', 'FLINKS_CUSTOMER_ID', 'FLINKS_API_SECRET'],
  plaid: ['PLAID_CLIENT_ID', 'PLAID_SECRET', 'PLAID_ENV'],
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'POST seulement' });

  // 1. Utilisateur authentifié (jeton Supabase de la session).
  const auth = req.headers.get('Authorization') ?? '';
  const url = Deno.env.get('SUPABASE_URL');
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !anon) return json(500, { error: 'Fonction mal configurée' });
  const userClient = createClient(url, anon, { global: { headers: { Authorization: auth } } });
  const { data: user, error } = await userClient.auth.getUser();
  if (error || !user.user) return json(401, { error: 'Non connecté' });

  // 2. Fournisseur demandé et clés présentes ?
  const body = await req.json().catch(() => ({}));
  const provider: Provider = body?.provider === 'plaid' ? 'plaid' : 'flinks';
  const missing = REQUIRED[provider].filter((k) => !Deno.env.get(k));
  if (missing.length) {
    return json(501, {
      configured: false,
      provider,
      message: 'Synchronisation bancaire pas encore branchée. Utilise l’import CSV ou la saisie manuelle.',
      missing,
    });
  }

  // 3. Les clés sont là mais l'adaptateur n'est pas écrit : on refuse plutôt que de simuler.
  return json(501, {
    configured: false,
    provider,
    message: `Clés ${provider} présentes, mais l'adaptateur n'est pas encore écrit (voir docs/bank-sync.md).`,
    missing: [],
  });
});
