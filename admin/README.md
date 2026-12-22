# QRESTO Super Admin

Console web privée de gestion de la plateforme QRESTO. Cette application Next.js est conçue pour être déployée séparément depuis le dossier `admin/`.

## Variables d'environnement

Configurer dans Vercel (Production, Preview et Development) :

- `NEXT_PUBLIC_SUPABASE_URL` : URL du projet QRESTO.
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` : clé publishable/anon du projet.

Ne jamais ajouter de clé `service_role` ou de clé secrète dans le navigateur.

## Autoriser le premier Super Admin

1. Créer un compte utilisateur normal dans QRESTO avec l'adresse e-mail souhaitée.
2. Depuis le SQL Editor Supabase, exécuter la requête ci-dessous en remplaçant l'adresse e-mail :

```sql
insert into public.platform_admins (user_id, role, is_active)
select id, 'super_admin', true
from auth.users
where lower(email) = lower('VOTRE_EMAIL')
on conflict (user_id) do update set role='super_admin', is_active=true;
```

3. Se connecter sur la console avec ce compte.

Les autorisations réelles sont contrôlées par les politiques RLS PostgreSQL, pas seulement par l'interface web.
