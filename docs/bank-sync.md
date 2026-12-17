# Synchronisation bancaire

**État : préparée, pas branchée.** Aujourd'hui, les finances fonctionnent avec la saisie manuelle et l'import CSV.

## Ce qui est en place

- Table `bank_connections` : fournisseur, institution, statut, date de dernière synchro et **seulement l'id** d'un secret Supabase Vault (`vault_secret_id`). Les utilisateurs peuvent la lire et supprimer leurs lignes, pas les écrire : seule une fonction serveur (service_role) les crée.
- Comptes et transactions acceptent `source = 'sync'` et un `external_id` ; la détection de doublons, les règles de catégorie et l'isolation par utilisateur (RLS + triggers de propriétaire) s'appliquent pareil.
- Edge Function `supabase/functions/bank-link` : vérifie la session, vérifie les clés du fournisseur, et répond **501 avec la liste de ce qui manque**. Elle ne simule aucune donnée.

## Règle de sécurité

LIFE OS ne demande, ne reçoit et ne stocke **jamais** d'identifiants bancaires. L'utilisateur se connecte dans le widget de l'agrégateur ; LIFE OS ne reçoit qu'un jeton, rangé chiffré dans Vault.

## Reste à connecter

1. Choisir le fournisseur : **Flinks** (meilleure couverture des banques et caisses québécoises et canadiennes) ou **Plaid** (Canada). Ouvrir un compte et obtenir les clés.
2. Mettre les clés en secrets de fonction : `supabase secrets set FLINKS_INSTANCE=… FLINKS_CUSTOMER_ID=… FLINKS_API_SECRET=…` (ou `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV`).
3. Écrire l'adaptateur dans `bank-link` : démarrer le widget, échanger le jeton, le mettre dans Vault (`vault.create_secret`), créer la ligne `bank_connections`, puis importer comptes et transactions avec un `external_id` stable.
4. Planifier une synchro nocturne (Supabase Cron) et passer `status` à `reauth_required` quand la banque demande une nouvelle connexion.
5. Ajouter le bouton « Relier ma banque » dans la carte *Synchronisation bancaire* de la page Finances.
