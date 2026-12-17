# LIFE OS

Plateforme personnelle de gestion de vie : suivi quotidien, finances, santé, productivité, objectifs et analytique.
Le plan d’architecture complet est dans le document « LIFE OS : plan d’architecture ».

## Organisation

| Dossier | Rôle |
| --- | --- |
| `apps/web` | Application web Next.js (App Router), connexion Supabase par lien courriel |
| `apps/mobile` | Application iOS et Android (Expo), connexion par code courriel |
| `packages/ui` | Système de design : couleurs (clair et sombre, contraste vérifié), espacements, typographie |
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
pnpm --filter @lifeos/ui test       # contraste des couleurs
pnpm --filter @lifeos/web test      # rendu de l’aperçu et des paramètres
pnpm db:test                        # migrations + tests RLS (Postgres local, utilisateur non root)
pnpm --filter @lifeos/web dev       # http://localhost:3000
pnpm --filter @lifeos/mobile start  # Expo
```

## Avancement

- **Phase 0** : monorepo, schéma, sécurité par utilisateur, CI.
- **Phase 1** : système de design commun, navigation (barre latérale sur ordinateur, barre du bas sur mobile), aperçu calculé par la fonction SQL `overview()` à partir des vraies données, paramètres (profil, fuseau, thème, heures de rappel). Les sections pas encore construites le disent.
- **Phase 2** : suivi quotidien. Bilan du matin (humeur, sommeil, questions, habitudes) et du soir (5 prières, Coran, entraînement, cardio, eau, travail, repas, préparation au sommeil, bilan personnel). Les questions conditionnelles s’affichent selon les réponses ; habitudes et questions se personnalisent dans `/daily/setup` (archivage sans perte d’historique). Jours passés via `/daily?date=` et calendrier `/daily/history`. Enregistrement atomique par la fonction SQL `save_checkin()`, qui revérifie chaque champ et recalcule les stats du jour. Même écran sur mobile (onglet Suivi).
- **Phase 3** : finances en CAD. Comptes (chèques, épargne, carte, prêt…) et valeur nette, transactions (revenu, dépense, transfert) avec modification et filtres, récurrences qui s’inscrivent d’elles-mêmes, détection de doublons, import CSV des relevés canadiens (colonnes devinées puis confirmées, aperçu, réimport sans doublon), budgets mensuels, objectifs d’épargne et dettes liés à un compte, rapports sur 6, 12 ou 24 mois et par catégorie. Tout est calculé en SQL (`finance_summary()`, `finance_months()`) à partir des vraies données. Onglet Finances sur mobile (résumé et saisie rapide). La synchro bancaire est préparée mais pas branchée : voir `docs/bank-sync.md`.
- **Phase 4** : santé, productivité, objectifs et calendrier. Santé : pesées (variation, IMC si la taille est donnée), séances avec exercices et séries (volume soulevé), nutrition, cibles quotidiennes ; sommeil et eau viennent des bilans, sans double saisie (`health_summary()`). Tâches groupées (en retard, aujourd’hui, 7 jours, plus tard, sans date), priorités, répétitions qui créent la suivante quand on coche (`complete_task()`, `reopen_task()`), projets et lien vers un objectif ; une tâche compte au jour local où elle est cochée. Objectifs chiffrés à la hausse ou à la baisse, historique des valeurs, atteinte détectée (`add_goal_update()`, `goals_summary()`). Calendrier du mois qui rassemble tâches, bilans, séances, pesées, échéances et dépenses prévues (`calendar_range()`), sans rien stocker de plus. Onglets Tâches et Santé sur mobile (cocher, ajouter, pesée rapide). Les montres et applis santé (HealthKit, Health Connect) arrivent avec la phase 7 : la colonne `source` des séances est prête.
- **Phase 5** : analytique sur 7 jours, 30 jours, 90 jours ou 12 mois, comparée à la période précédente de même durée. Prières, entraînement, tâches, humeur et sommeil, Coran, dépenses et taux d’épargne ; séries en cours (bilans, 5 prières, entraînement) ; graphiques par jour, semaine ou mois avec le tableau des chiffres ; habitudes, dépenses par catégorie, poids, réponses du soir ; comparaisons d’humeur (sport, sommeil, prières) affichées seulement avec au moins 5 jours de chaque côté. Tout est recalculé par la fonction SQL `analytics()` à partir des tables sources : un jour sans bilan reste « pas de donnée », jamais 0, et les moyennes comptent depuis ta première donnée. Onglet Stats sur mobile.
- **Phase 6** : notifications. Rappels calculés en base dans le fuseau de chacun (`generate_notifications()`) : bilan du matin ou du soir s’il n’est pas fait, tâches du jour et en retard, rappel précis d’une tâche, paiement récurrent de demain, budget dépassé, échéance d’objectif, rapport de la semaine et du mois avec les vrais chiffres. Boîte de rappels sur le web (`/notifications`) et sur mobile, nouveaux réglages (types de rappels, téléphone ou courriel). Fonction Edge `notify` prête pour le courriel (Resend) et le push (Expo), coupée tant que ses clés manquent : voir `docs/notifications.md`.
- **Phase 7** : app mobile complète. Barre du bas (Aperçu, Suivi, Tâches, Finances, Plus) et menu Plus (Santé, Objectifs, Agenda, Stats, Rappels, Réglages) ; toucher un rappel ouvre le bon écran. Objectifs, agenda des 14 prochains jours, entraînement rapide et réglages des rappels sur mobile. Synchro santé prête côté serveur (`import_health_data()`, sans doublon, la pesée manuelle gagne) ; la lecture d’Apple Santé et Health Connect reste à brancher dans une build native. Configuration EAS pour construire et publier : voir `docs/mobile.md`.
- **Phase 8** : sécurité et tests. Audit automatique du schéma à chaque CI (RLS et règles sur chaque table, aucun droit pour les visiteurs, pas de TRUNCATE, fonctions à privilèges limitées à leur propriétaire, aucune colonne pour des identifiants bancaires). Export de toutes ses données en JSON et suppression du compte (web et app). Site durci : CSP avec nonce, HSTS, messages de connexion fixes, déconnexion protégée. Messages après une action passés par un cookie serveur (plus aucun texte dans l’adresse), session mobile chiffrée (clé dans le trousseau du téléphone). Failles de dépendances vérifiées en CI. Détails et limites connues : `docs/security.md`.

## Ce qui reste à connecter

1. **Projet Supabase** : créer le projet, puis `supabase link` et `supabase db push` pour appliquer `supabase/migrations`. Copier l’URL et la clé publique dans `apps/web/.env.local` et `apps/mobile/.env` (voir `.env.example`).
2. **Courriels de connexion** : dans Supabase > Authentication > URL Configuration, ajouter l’URL du site et `/auth/callback`. Pour le mobile, ajouter `{{ .Token }}` au modèle « Magic Link » pour envoyer le code à 6 chiffres.
3. **Hébergement web** (Vercel ou autre) avec les mêmes variables.
4. **Synchro bancaire** : compte Flinks ou Plaid et ses clés, puis l’adaptateur de la fonction `bank-link` (étapes dans `docs/bank-sync.md`). D’ici là : saisie manuelle et import CSV.
5. **Rappels** : déployer la fonction `notify`, son secret et la tâche planifiée aux 15 minutes ; clés Resend pour le courriel ; projet Expo pour le push (étapes dans `docs/notifications.md`).
6. **App mobile** : projet Expo (`eas init`), icône et écran de démarrage, comptes Apple Developer et Google Play, puis brancher Apple Santé et Health Connect dans une build native (étapes dans `docs/mobile.md`).
