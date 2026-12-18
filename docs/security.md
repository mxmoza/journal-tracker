# Sécurité (phase 8)

## Ce qui est en place et vérifié automatiquement

**Base de données** (`supabase/tests/security_audit_test.sql`, lancé à chaque CI). Les règles portent sur tout le schéma, donc une table ou une fonction ajoutée plus tard sans protection fait échouer la CI :
- RLS activée sur chaque table, au moins une règle d'accès par table, chaque règle filtre sur `auth.uid()`, aucune ne s'applique aux visiteurs.
- Les visiteurs non connectés (`anon`) n'ont aucun droit sur les tables ni sur les fonctions (la connexion passe par le schéma `auth`).
- `TRUNCATE`, qui ignore la RLS, est retiré à tout le monde côté client.
- Chaque fonction à privilèges (`security definer`) fixe son `search_path` et, si une personne connectée peut l'appeler, se limite à ses propres données.
- Les fonctions d'envoi des rappels restent réservées au serveur.
- Aucune colonne ne peut contenir d'identifiants bancaires (mot de passe, numéro de carte ou de compte, transit, etc.). Les jetons d'agrégateur iront dans Supabase Vault, jamais dans une table.
- Les vues lisent avec les droits de la personne (`security_invoker`).

**Tes données**
- Paramètres > Tes données > « Télécharger mes données » : un fichier JSON avec tout ce qui t'appartient (`export_my_data()`), sans identifiants internes ni jetons d'appareil.
- « Supprimer mon compte » sur le web et dans l'app (exigé par l'App Store) : `delete_my_account('SUPPRIMER')` efface le compte, toutes ses lignes (testé table par table) et ses secrets Vault.

**Site web** (`apps/web/src/lib/security.ts`, testé, et vérifié sur le site lancé) :
- Politique de contenu (CSP) avec un nonce neuf à chaque page : seuls nos scripts s'exécutent ; le site ne peut pas être affiché dans un cadre (`frame-ancestors 'none'`) ; formulaires seulement vers le site.
- HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`.
- Page de connexion : l'adresse ne transporte qu'un code d'erreur, jamais un texte affiché tel quel. Le lien de connexion utilise `NEXT_PUBLIC_SITE_URL` quand il est défini.
- Déconnexion refusée si la requête vient d'un autre site.
- Messages après une action (« enregistré », « impossible… ») : le texte n'est jamais dans l'adresse. Le serveur le pose dans un cookie httpOnly de 2 minutes (`lifeos-flash`), et l'adresse ne porte qu'un identifiant aléatoire (`?n=`) ; la page n'affiche le message que si les deux correspondent (`src/lib/flash.ts`). Un lien piégé ne peut donc rien faire afficher.
- Server Actions : Next.js vérifie l'origine ; chaque entrée est validée par Zod puis par la base.

**Dépendances** : la CI échoue si une faille haute ou critique touche une dépendance de production (`pnpm audit --prod --audit-level high`). Aujourd'hui : 2 failles modérées dans `minimatch`, utilisé seulement par l'outillage de build d'Expo, pas dans l'app.

**Mobile** : la session Supabase est chiffrée (AES-256) avant d'aller dans AsyncStorage ; la clé, neuve à chaque écriture, reste dans le trousseau du téléphone (`expo-secure-store`, lisible seulement téléphone déverrouillé, jamais copiée vers un autre appareil). Une ancienne session en clair est effacée : il faut se reconnecter une fois. Voir `apps/mobile/src/sessionStorage.ts`.

## Limites connues, à reprendre

- La limite de demandes de lien de connexion est celle de Supabase Auth (à régler dans Authentication > Rate Limits).
- Pas de test de bout en bout dans un vrai navigateur ni sur un vrai téléphone : l'environnement de développement n'en a pas. À ajouter (Playwright, Maestro) une fois Supabase branché.

## À faire au déploiement

1. Définir `NEXT_PUBLIC_SITE_URL` et n'autoriser que cette adresse dans Supabase > Authentication > URL Configuration.
2. Activer le CAPTCHA (Authentication > Attack Protection) pour limiter les abus du formulaire de connexion.
3. Garder `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET` et les clés Resend uniquement dans les secrets des fonctions Edge.
