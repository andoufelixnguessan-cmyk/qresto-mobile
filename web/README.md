# QRESTO Web — Espace restaurateur

Cette interface web reprend les fonctionnalités de l'application QRESTO Mobile et utilise le même projet Supabase.

## Fonctionnalités
- Connexion et création de compte avec Supabase Auth.
- Création et modification des informations du restaurant.
- Tableau de bord avec commandes actives, chiffre du jour, articles et tables.
- Commandes en temps réel, détail des articles et mise à jour des statuts.
- Menu digital : catégories, création, modification, disponibilité et suppression des articles.
- Tables : création, QR code individuel, impression du QR code.
- Interface responsive : ordinateur, tablette et téléphone.

## Backend existant
Le site utilise les tables déjà utilisées par l'application mobile :
`restaurants`, `restaurant_members`, `products`, `categories`, `restaurant_tables`, `orders` et `order_items`.

Le SQL de démonstration utilisant `menu`, `commandes` et `tables_qr` n'est pas exécuté : il créerait un deuxième modèle de données incompatible avec l'application. Les plats et tables de démonstration ne sont pas ajoutés.

## Configuration
Le workflow GitHub Pages génère `config.js` à partir des secrets du dépôt :
- `NEXT_PUBLIC_SUPABASE_URL` ou `SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` ou `SUPABASE_PUBLISHABLE_KEY`

La clé publishable/anon est une clé cliente publique. Ne jamais utiliser la clé `service_role` dans ce site.

## Adresse de prévisualisation
Après un déploiement GitHub Pages réussi :
`https://andoufelixnguessan-cmyk.github.io/qresto-mobile/restaurant/`

Les clients continuent d'utiliser le menu public existant après scan des QR codes. Cette interface est réservée à la gestion du restaurant.
