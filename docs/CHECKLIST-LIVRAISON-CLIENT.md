# Checklist de Livraison Client & Mise en Production — Maison Noura V2

_Guide opérationnel pas-à-pas pour passer du code livré (prêt à 100 % côté applicatif) à l'ouverture publique de la boutique._

---

## Étape 1 — Sécuriser les comptes & le dépôt (30 min)

1. **GitHub (`NF-09`)** :
   - _Settings → General → Danger Zone → Change repository visibility → Private_.
   - Transférer la propriété du dépôt au compte du propriétaire si ce n'est pas déjà fait (`NF-15`).
2. **MFA & Séparation des tâches (`NF-08`)** :
   - Se connecter sur `/admin/settings` avec chaque compte administrateur.
   - Enrôler un facteur TOTP (Google Authenticator / 1Password / Authy).
   - Activer **« MFA obligatoire pour tout le personnel »** et **« Séparation des tâches »**, puis enregistrer.

---

## Étape 2 — Mettre en place Staging & Sauvegardes (1 h)

1. **Environnement de staging (`NF-01`)** :
   - Suivre la procédure exacte dans [STAGING-ET-DEPLOIEMENT.md](./STAGING-ET-DEPLOIEMENT.md) :
     - Créer un second projet Supabase (`maison-noura-staging`).
     - Appliquer le schéma complet (`supabase/bootstrap.sql`).
     - Configurer les variables d'environnement Vercel **Preview** sur le projet staging (avec `VITE_APP_ENV=staging` pour activer le bandeau staging et bloquer tout envoi réel d'e-mail/SMS).
2. **Sauvegardes nocturnes & restauration (`NF-12`)** :
   - Ajouter les secrets GitHub du workflow de sauvegarde nocturne (URL DB, clé de chiffrement, bucket de stockage).
   - Déclencher un premier run manuel dans GitHub Actions et valider la restauration isolée (`T-010`).

---

## Étape 3 — Configurer la boutique en production (30 min)

Dans **Admin → Configuration** (écran unique `F-50`) :

- **Identité légale (`F-05`)** : saisir raison sociale, adresse, téléphone, e-mail de contact, mentions légales et **matricule fiscal** (dès création de la société).
- **Paiement (`F-20`, H1)** : laisser les passerelles en ligne masquées tant qu'elles n'ont pas été testées en sandbox puis en réel (COD actif par défaut).
- **Marketing & Réseaux sociaux (`F-37`, `F-38`)** :
  - Renseigner Pixel ID et token Meta CAPI.
  - Copier les URLs `/api/meta-catalog.xml` et `/api/google-merchant.xml` (depuis _Admin → Marketing_) dans Meta Commerce Manager et Google Merchant Center.
- **Supervision (`F-44`, `NF-13`)** :
  - Ajouter `VERCEL_API_TOKEN` et `VERCEL_PROJECT_ID` dans les variables serveur Vercel pour afficher l'historique des déploiements dans _Admin → Système_.
  - Brancher un moniteur externe gratuit ou pro (UptimeRobot / Better Stack) sur `https://<domaine>/api/health` (intervalle 1–5 min, alerte e-mail/SMS).
- **Points de vente (`F-59`, optionnel au lancement)** : saisir les magasins dès qu'un point de vente physique est ouvert.

---

## Étape 4 — Jouer la charge et la recette sur Staging (1 journée)

1. **Générer les jeux de données et lancer la charge (`NF-04`, `T-004`, `T-011`)** :
   - Suivre [TESTS-DE-CHARGE.md](./TESTS-DE-CHARGE.md) avec `scripts/load-test.mjs` et `scripts/stock-race-test.mjs` contre **staging uniquement** (les scripts refusent automatiquement la production).
   - Choisir les offres **Supabase Pro** et **Vercel Pro** selon les métriques p50/p95/p99 et bande passante mesurées (`NF-21`).
2. **Recette manuelle (`T-001` à `T-012`)** :
   - Parcourir [CAHIER-DE-TESTS.md](./CAHIER-DE-TESTS.md) (mobile Android, iOS, desktop, FR + AR/RTL, impression papier).
   - Remplir et signer [PROCES-VERBAL-RECETTE.md](./PROCES-VERBAL-RECETTE.md).

---

## Étape 5 — Nettoyage & Ouverture publique

1. Archiver / nettoyer toutes les commandes et données de test de la base de production avant la première vraie commande.
2. Vérifier `/api/health` → `200 OK`, puis ouvrir la boutique.
3. Former chaque rôle de l'équipe avec [GUIDE-UTILISATEUR.md](./GUIDE-UTILISATEUR.md), [GUIDE-ADMIN-MODULES.md](./GUIDE-ADMIN-MODULES.md) et le plan de formation dans [RUNBOOKS-EXPLOITATION.md](./RUNBOOKS-EXPLOITATION.md).

---

## Index complet des livrables remis (`NF-15`, `NF-16`)

| Livrable                                          | Fichier                                                                                                                              |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| État de recette exigence par exigence (82 lignes) | [RECETTE-CDC-V2.md](./RECETTE-CDC-V2.md)                                                                                             |
| Procès-Verbal de recette & Go/No-Go               | [PROCES-VERBAL-RECETTE.md](./PROCES-VERBAL-RECETTE.md)                                                                               |
| Cahier de tests manuels (`T-001`..`T-012`)        | [CAHIER-DE-TESTS.md](./CAHIER-DE-TESTS.md)                                                                                           |
| Rapport de sécurité & conformité                  | [RAPPORT-SECURITE.md](./RAPPORT-SECURITE.md)                                                                                         |
| Architecture technique                            | [ARCHITECTURE.md](./ARCHITECTURE.md)                                                                                                 |
| Base de données & dictionnaire des données        | [DATABASE.md](./DATABASE.md), [DICTIONNAIRE-DES-DONNEES.md](./DICTIONNAIRE-DES-DONNEES.md)                                           |
| Dictionnaire des KPI                              | [DICTIONNAIRE-KPI.md](./DICTIONNAIRE-KPI.md)                                                                                         |
| Documentation API & webhooks                      | [API.md](./API.md)                                                                                                                   |
| Dépendances & licences                            | [DEPENDANCES-ET-LICENCES.md](./DEPENDANCES-ET-LICENCES.md)                                                                           |
| Guides utilisateur & admin par module             | [GUIDE-UTILISATEUR.md](./GUIDE-UTILISATEUR.md), [GUIDE-ADMIN-MODULES.md](./GUIDE-ADMIN-MODULES.md)                                   |
| Staging, déploiement & tests de charge            | [STAGING-ET-DEPLOIEMENT.md](./STAGING-ET-DEPLOIEMENT.md), [TESTS-DE-CHARGE.md](./TESTS-DE-CHARGE.md)                                 |
| Runbooks exploitation, sécurité & formation       | [RUNBOOKS-EXPLOITATION.md](./RUNBOOKS-EXPLOITATION.md), [RUNBOOK-EXPLOITATION-ET-SECURITE.md](./RUNBOOK-EXPLOITATION-ET-SECURITE.md) |
