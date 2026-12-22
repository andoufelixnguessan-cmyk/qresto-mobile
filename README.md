# QRESTO Mobile

Application mobile du restaurateur QRESTO (Expo / React Native).

## Fonctionnalités actuellement intégrées
- Connexion et création de compte avec Supabase Auth.
- Création du premier restaurant et rattachement du compte comme propriétaire.
- Tableau de bord : commandes actives, chiffre du jour et nombre d'articles.
- Liste des commandes avec mise à jour de statut.
- Consultation du détail d'une commande : articles, quantités, prix unitaires, notes et total.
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

Avant la première compilation, connecter le projet avec `npx eas-cli login`, puis `npx eas-cli build:configure` (le projet EAS reçoit alors son identifiant). Définir également les variables `EXPO_PUBLIC_SUPABASE_URL` et `EXPO_PUBLIC_SUPABASE_ANON_KEY` dans l'environnement EAS utilisé pour la compilation.

Après connexion à un compte Expo :
```bash
npx eas-cli build --platform android --profile preview
```

## Backend
Le projet utilise le backend Supabase QRESTO existant. Les tables et politiques RLS existantes sont conservées. Aucun changement de schéma n'est requis pour les fonctions déjà intégrées.

## Lancer la compilation APK sans ordinateur

Le dépôt contient le workflow GitHub Actions `Build QRESTO Android APK`. Pour l'utiliser depuis un téléphone :
1. Créer un compte Expo sur https://expo.dev/ et générer un jeton dans https://expo.dev/settings/access-tokens.
2. Dans GitHub, ouvrir `Settings > Secrets and variables > Actions > New repository secret` et ajouter `EXPO_TOKEN` (jeton Expo), `SUPABASE_URL` (URL du projet QRESTO) et `SUPABASE_PUBLISHABLE_KEY` (clé publishable Supabase).
3. Ouvrir l'onglet `Actions`, sélectionner `Build QRESTO Android APK`, puis `Run workflow`.
4. La compilation crée un APK via EAS. Le lien de téléchargement apparaît dans les détails du build Expo.

Les deux valeurs Supabase sont des paramètres publics utilisés dans l'application cliente ; ne jamais mettre une clé `service_role` dans ces secrets.

## État
Le code est enregistré dans GitHub. La compilation Android (APK) n'a pas encore été lancée : il faut d'abord lier le projet à un compte Expo/EAS et y configurer les deux variables Supabase publiques, puis tester l'APK sur un appareil Android réel.

## Build Android

Every update pushed to `main` triggers the preview APK workflow. The Android package uses the QRESTO launcher icon and branded splash assets generated from the SVG masters during dependency installation.
