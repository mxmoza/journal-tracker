# LIFE OS

Plateforme personnelle de gestion de vie : suivi quotidien, finances, santé, productivité, objectifs et analytique.
Le plan d’architecture complet est dans le document « LIFE OS : plan d’architecture ».

## Organisation

| Dossier | Rôle |
| --- | --- |
| `apps/web` | Application web Next.js (App Router), connexion Supabase par lien courriel |
| `apps/mobile` | Application iOS et Android (Expo), connexion par code courriel |
| `packages/core` | Calculs partagés (prières, séries, soldes, valeur nette, budgets, doublons), validation Zod |
| `supabase/migrations` | Schéma PostgreSQL et sécurité par utilisateur (RLS) |
| `supabase/tests` | Tests de sécurité sur un vrai Postgres local |

## Principes

- Chaque ligne appartient à un utilisateur ; la RLS limite tout accès à `user_id = auth.uid()`.
- Une ligne ne peut pas pointer vers les données d’un autre utilisateur (vérifié par trigger).
- Aucun identifiant bancaire n’est stocké. `bank_connections` ne garde qu’une référence vers un secret Supabase Vault, et seules les fonctions serveur peuvent créer une connexion.
- Les statistiques (`daily_stats`) sont recalculées à partir des données saisies par `refresh_daily_stats()` ; personne ne peut les écrire à la main.
- Montants en `numeric(14,2)` côté base et en cents entiers côté code.

## Démarrer

```bash
pnpm install
pnpm --filter @lifeos/core test     # calculs partagés
pnpm db:test                        # migrations + tests RLS (Postgres local, utilisateur non root)
pnpm --filter @lifeos/web dev       # http://localhost:3000
pnpm --filter @lifeos/mobile start  # Expo
```

## Ce qui reste à connecter

1. **Projet Supabase** : créer le projet, puis `supabase link` et `supabase db push` pour appliquer `supabase/migrations`. Copier l’URL et la clé publique dans `apps/web/.env.local` et `apps/mobile/.env` (voir `.env.example`).
2. **Courriels de connexion** : dans Supabase > Authentication > URL Configuration, ajouter l’URL du site et `/auth/callback`. Pour le mobile, ajouter `{{ .Token }}` au modèle « Magic Link » pour envoyer le code à 6 chiffres.
3. **Hébergement web** (Vercel ou autre) avec les mêmes variables.
4. **Phase 3** : compte Flinks ou Plaid pour la synchronisation bancaire canadienne.
5. **Phase 7** : comptes développeur Apple et Google pour publier l’app et activer HealthKit et Health Connect.
