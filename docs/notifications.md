# Notifications (phase 6)

## Ce qui marche déjà

- **Calcul en base** : `public.generate_notifications()` passe sur chaque personne, dans son fuseau horaire, et crée les rappels dus dans la table `notifications` :
  - bilan du matin ou du soir, seulement s'il n'est pas encore fait, dans les 3 h qui suivent l'heure choisie ;
  - tâches du jour et en retard (un résumé par jour, avec le matin) et rappels précis posés sur une tâche (`remind_at`) ;
  - paiement récurrent prévu demain ;
  - budget du mois dépassé (une fois par budget et par mois) ;
  - objectif actif dont l'échéance arrive dans 7 jours ou moins ;
  - rapport de la semaine le lundi et du mois le 1er, avec les vrais chiffres de la période (ou « Aucune donnée enregistrée »).
  Une clé de dédoublonnage par rappel garantit qu'un passage toutes les 15 minutes ne crée jamais deux fois le même rappel. Les alertes sans heure fixe ne sont créées qu'entre l'heure du matin et 22 h.
- **Boîte de rappels** : page web `/notifications` et onglet Rappels sur mobile (lire, tout marquer lu, supprimer les lus). Seule la base crée des rappels ; une personne ne peut que les lire, les marquer lus ou les supprimer.
- **Réglages** : heures et types de rappels, et canal (téléphone, courriel). Le courriel est désactivé par défaut.
- **Mobile** : « Activer les rappels » demande l'autorisation. Si le push est branché, le téléphone s'inscrit (`push_tokens`) ; sinon, il programme en secours deux rappels quotidiens locaux aux heures des réglages (ceux-là ne savent pas si le bilan est déjà fait).

## Ce qui reste à brancher

1. **Fonction Edge `notify`** : `supabase functions deploy notify --no-verify-jwt`, puis le secret `CRON_SECRET` (une longue valeur au hasard) : `supabase secrets set CRON_SECRET=...`. Sans ce secret, la fonction répond 501.
2. **Tâche planifiée toutes les 15 minutes** : dans Supabase > Integrations > Cron, une tâche `*/15 * * * *` qui fait un POST sur `https://<projet>.supabase.co/functions/v1/notify` avec l'en-tête `x-cron-secret`. Tant qu'elle n'existe pas, aucun rappel n'est calculé.
3. **Courriel** (facultatif) : compte Resend, domaine vérifié, puis `RESEND_API_KEY` et `NOTIFY_FROM_EMAIL` (ex. `LIFE OS <rappels@ton-domaine.ca>`), et `SITE_URL` pour les liens. Sans ces clés, rien n'est envoyé par courriel et la réponse de la fonction liste ce qui manque.
4. **Push** : créer le projet Expo (`eas init`), ce qui ajoute `extra.eas.projectId` dans la config de l'app ; puis les identifiants FCM (Android) et APNs (iOS) dans EAS. Les push ne marchent que dans une vraie build (phase 7), pas dans Expo Go. `EXPO_ACCESS_TOKEN` seulement si la sécurité des push est activée sur le compte Expo.

## Vérifié

- 33 vérifications SQL (`supabase/tests/notifications_test.sql`) : heures locales, fuseaux, dédoublonnage, rappels sautés quand le bilan est fait, vrais montants et comptes, droits (seul le serveur crée et envoie).
- Logique d'envoi (`supabase/functions/_shared/notify-plan.ts`) testée dans `packages/core/test/notify-plan.test.ts` : courriel avec lien, un push par appareil, lecture des tickets Expo (jeton désinscrit oublié).
- Pas vérifié ici : un vrai envoi Resend ou Expo, faute de clés.
