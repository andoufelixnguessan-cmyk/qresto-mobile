# QRESTO Mobile

Application mobile du restaurateur QRESTO (Expo / React Native).

## Fonctionnalités actuellement intégrées
- Connexion et création de compte avec Supabase Auth.
- Création du premier restaurant et rattachement du compte comme propriétaire.
- Tableau de bord : commandes actives, chiffre du jour et nombre d'articles.
- Liste des commandes avec mise à jour de statut.
- Actualisation des commandes via Supabase Realtime.
- Gestion du menu : création de catégories et d'articles, modification, suppression et disponibilité.
- Création des tables et génération de QR codes clients.
- Modification des informations du restaurant.
- Navigation par rubriques séparées.

Les clients continuent à commander depuis le navigateur après scan du QR code. Ils n'ont pas besoin d'installer cette application.

## Configuration
Créer un fichier `.env` à la racine avec les clés publiques du projet Supabase :

```env
EXPO_PUBLIC_SUPABASE_URL=https://VOTRE_PROJET.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=VOTRE_CLE_PUBLISHABLE
```

Ne jamais utiliser la clé `service_role` dans l'application mobile ni la committer dans Git.

## Lancement local
```bash
npm install
npx expo start
```

## Construction cloud Android
Le fichier `eas.json` contient un profil `preview` pour générer un APK de test et un profil `production` pour un Android App Bundle (AAB).

Après connexion à un compte Expo :
```bash
npx eas-cli build --platform android --profile preview
```

## Backend
Le projet utilise le backend Supabase QRESTO existant. Les tables et politiques RLS existantes sont conservées. Aucun changement de schéma n'est requis pour les fonctions déjà intégrées.

## État
Le code de l'application est en cours de réalisation. Les fonctionnalités doivent encore être compilées et testées sur un appareil Android réel avant toute diffusion. La configuration du projet EAS et les identifiants Expo restent à finaliser.
