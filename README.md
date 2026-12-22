# QRESTO Mobile

Application mobile restaurateur QRESTO (Expo / React Native).

## Architecture
- Application restaurateur Android/iOS.
- Commande client via QR dans le navigateur (aucune installation client).
- Backend Supabase existant de QRESTO.

## Configuration
1. Copier `.env.example` vers `.env`.
2. Renseigner l'URL Supabase et la clé publishable.
3. Installer les dépendances avec `npm install`.
4. Lancer avec `npx expo start`.

Ne jamais ajouter une clé Supabase service_role dans l'application mobile.
