# Environnement de Staging & Déploiement (NF-01)

Ce guide explique comment isoler complètement la pré-production (`staging`) de la production (`main` / Supabase `msjlwxjsmijwnyywhknf`).

---

## 1. Créer le projet Supabase de staging (gratuit)

1. Ouvrir [Supabase Dashboard](https://supabase.com/dashboard) → **New Project**.
2. Nommer le projet **`greenshop-staging`**, choisir la région EU (`eu-central-1` ou `eu-west-3`), définir un mot de passe base de données fort.
3. Une fois le projet prêt, récupérer dans **Project Settings → API / Database** :
   - `STAGING_SUPABASE_URL` (`https://<ref-staging>.supabase.co`)
   - `STAGING_SUPABASE_ANON_KEY` (publishable key)
   - `STAGING_SUPABASE_SERVICE_ROLE_KEY` (secret serveur)
   - `STAGING_DB_URL` (`postgresql://postgres:<password>@db.<ref-staging>.supabase.co:5432/postgres`)

## 2. Initialiser le schéma et le jeu de données de staging

```bash
# 1. Appliquer le schéma complet (bootstrap.sql) ou toutes les migrations manquantes
export STAGING_DB_URL="postgresql://postgres:<password>@db.<ref-staging>.supabase.co:5432/postgres"
node scripts/staging-apply-migrations.mjs

# 2. Charger un jeu de données réaliste (magasins, produits, lots, packs)
node scripts/seed-staging.mjs
```

> **Garde-fou intégré** : `scripts/staging-apply-migrations.mjs` et `scripts/seed-staging.mjs` refusent immédiatement de s'exécuter si `STAGING_DB_URL` contient la référence du projet de production (`msjlwxjsmijwnyywhknf`).

## 3. Configurer l'environnement Vercel Preview (branche `staging`)

1. Créer la branche `staging` depuis `main` : `git checkout -b staging && git push -u origin staging`.
2. Dans **Vercel Dashboard → Project → Settings → Environment Variables**, ajouter pour l'environnement **Preview** (scopé à la branche `staging`) :
   - `APP_ENV=staging`
   - `VITE_APP_ENV=staging`
   - `VITE_SUPABASE_URL=<STAGING_SUPABASE_URL>`
   - `VITE_SUPABASE_PUBLISHABLE_KEY=<STAGING_SUPABASE_ANON_KEY>`
   - `SUPABASE_SERVICE_ROLE_KEY=<STAGING_SUPABASE_SERVICE_ROLE_KEY>`
   - `CRON_SECRET=<secret-staging-distinct>`
3. Lorsque `APP_ENV=staging` / `VITE_APP_ENV=staging` est actif :
   - un bandeau jaune **« STAGING »** s'affiche en haut de la boutique et de l'administration ;
   - les envois externes (e-mails, SMS, codes OTP, WhatsApp, API transporteurs, événements Meta) passent automatiquement en **mode simulation** (aucun client réel n'est contacté).

## 4. Déploiement en production (`main`)

1. **Toujours appliquer les nouvelles migrations SQL sur Supabase AVANT de pousser le code** :
   ```bash
   npx supabase db query --remote --yes -f supabase/migrations/0XXX_nom.sql
   ```
   *(Ne pas utiliser `supabase db push` sur ce projet.)*
2. Régénérer les types TypeScript et le bundle :
   ```bash
   npm run db:types
   npm run db:bundle
   npx tsc --noEmit
   npx vitest run
   ```
3. Pousser sur `main` (`git push origin main`) pour déclencher le déploiement Vercel automatique, puis vérifier `/api/health`.
4. **Ne jamais pousser si `npx tsc --noEmit` ou `npx vitest run` n'est pas 100 % vert.** Le workflow GitHub `CI` (`.github/workflows/ci.yml`) relance le typecheck et tous les tests à chaque push : s'il est rouge, corriger immédiatement.
