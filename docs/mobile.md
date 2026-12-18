# App mobile (phase 7)

L’app Expo (`apps/mobile`) couvre les mêmes données que le web, avec la même base Supabase et les mêmes règles RLS.

## Ce qui marche aujourd’hui

- Barre du bas : Aperçu, Suivi, Tâches, Finances, Plus. « Plus » ouvre Santé, Objectifs, Agenda, Stats, Rappels et Réglages.
- Toucher un rappel (push ou local) ouvre l’écran qui correspond à son lien (`tabForLink()` dans `@lifeos/core`).
- Objectifs : progression et ajout d’une valeur (`add_goal_update`).
- Agenda : les 14 prochains jours depuis `calendar_range()` (tâches, échéances, paiements prévus).
- Santé : pesée et entraînement rapides (le détail des exercices et séries reste sur le web).
- Réglages : heures et types de rappels, enregistrés dans `notification_prefs` et appliqués aux rappels du téléphone ; déconnexion.

## Synchro santé : prête côté serveur, à brancher côté téléphone

Côté serveur, tout est fait et testé :
- `import_health_data(source, weigh_ins, workouts)` importe pesées et séances, sans doublon (`external_id`), garde la pesée saisie à la main pour un jour donné, refuse les dates futures, limite à 500 éléments par liste, puis recalcule les stats des jours touchés.
- `health_sync_state` garde la date de la dernière synchro par source.
- `prepareHealthImport()` (dans `@lifeos/core`) transforme les échantillons du téléphone (date locale, dernière pesée du jour, types de séance).

Côté téléphone, `apps/mobile/src/health.ts` expose `HealthReader`. `getHealthReader()` répond aujourd’hui « pas encore disponible » avec la raison, et l’écran Santé l’affiche. Rien n’est simulé.

Pour brancher la lecture, il faut une build de développement (Expo Go ne charge pas ces modules) :
- **iOS (Apple Santé)** : `@kingstinct/react-native-healthkit` et son plugin, avec les textes `NSHealthShareUsageDescription` ; capacité HealthKit sur l’identifiant `app.lifeos.mobile`.
- **Android (Health Connect)** : `react-native-health-connect`, le plugin `expo-health-connect` et `expo-build-properties` (minSdk 26) ; permissions de lecture Poids et Exercice.
- Ensuite, implémenter `HealthReader.read(since)` dans `health.ts` pour renvoyer des `HealthSample`. Le reste (préparation, import, affichage) est déjà en place.

## Construire et publier (EAS)

`eas.json` définit trois profils : `development` (client de dev, interne), `preview` (APK Android ou build interne iOS) et `production` (numéro de build incrémenté à chaque fois). `app.json` porte la version, `runtimeVersion` (suit la version de l’app), le numéro de build iOS, le `versionCode` Android et la permission de notifications.

Ce qui reste à faire, dans l’ordre :
1. Compte Expo, puis `npx eas-cli init` dans `apps/mobile` : il écrit `extra.eas.projectId` dans la config. Ce projectId active aussi le push (sans lui, l’app programme les rappels en local).
2. Variables `EXPO_PUBLIC_SUPABASE_URL` et `EXPO_PUBLIC_SUPABASE_ANON_KEY` dans les variables d’environnement EAS.
3. Icône et écran de démarrage : fournis dans `apps/mobile/assets` (icône 1024 px sans transparence, icône adaptative Android, écran de démarrage via `expo-splash-screen`). À remplacer par un visuel définitif si besoin.
4. Compte Apple Developer (99 $ US/an) pour TestFlight et l’App Store ; clé APNs créée par `eas credentials`.
5. Compte Google Play (25 $ US une fois) ; projet Firebase et clé FCM v1 pour le push Android.
6. `eas build --profile preview`, tester sur un vrai téléphone, puis `eas build --profile production` et `eas submit`.

Note pnpm : si EAS ne trouve pas les paquets du monorepo, ajouter `node-linker=hoisted` dans `.npmrc`.
