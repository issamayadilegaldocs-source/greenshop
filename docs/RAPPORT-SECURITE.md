# Rapport de Sécurité & Conformité — Maison Noura V2

_Date : 7 décembre 2026 · Périmètre : NF-07, NF-08, NF-09, NF-10, NF-11, NF-15._
_Base : migration `0178` · Build Vite/Nitro production vérifié · 502/502 tests automatisés verts (137 fichiers)._

---

## 1. Synthèse des contrôles automatisés effectués

| Contrôle                                                  | Exigence     | Résultat             | Preuve / Suite de test                                                                                                                            |
| --------------------------------------------------------- | ------------ | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Aucun fichier `.env` suivi dans Git**                   | NF-09        | **OK**               | `git ls-files .env .env.local .env.production` → vide                                                                                             |
| **Scan du bundle navigateur (`.output/public`)**          | NF-09        | **OK**               | Aucun token (`sbp_`, `sk-ant-`, `sk-proj-`) ni clé `SUPABASE_SERVICE_ROLE_KEY` exposé dans le bundle client                                       |
| **Clés sensibles strictement serveur**                    | NF-09        | **OK**               | `SUPABASE_SERVICE_ROLE_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `CRON_SECRET`, `VERCEL_API_TOKEN` lus uniquement côté serveur                 |
| **RBAC & RLS par rôle + exports protégés en base**        | NF-07        | **OK**               | `db-lot10-rbac-retention`, `db-roles-v2`, `db-revue-lots-6-10-suite` (T-007 vérifié en base)                                                      |
| **MFA `aal2` côté serveur + Séparation des tâches (SoD)** | NF-08        | **Prêt (à activer)** | `db-mfa-sod`, `db-e2e` (remboursements réservés admin, validation achats/dépenses à 2 personnes)                                                  |
| **Protection XSS / CSS injection (thèmes & liens CMS)**   | NF-10        | **OK**               | `themes.test.ts` (regex hex `#RRGGBB`, allowlist polices/ombres/arrondis), `home-config.test.ts` (`safeHref` bloque `javascript:`, `//`, `data:`) |
| **Protection SQLi & intégrité financière/stock**          | NF-03, NF-10 | **OK**               | Toutes les opérations critiques passent par des RPC `SECURITY DEFINER` atomiques (`db-e2e`, `db-period-lock`)                                     |
| **Validation binaire des fichiers (magic bytes)**         | NF-10        | **OK**               | `security/file-magic.test.ts`                                                                                                                     |
| **Rate limiting multi-scopes & révocation de sessions**   | NF-10        | **OK**               | `db-rate-limit-scopes`, `db-sessions`                                                                                                             |
| **Protection endpoints Cron & Webhooks**                  | NF-10, F-20  | **OK**               | `src/routes/api/webhooks.test.ts` (14/14 tests : 401 sans `CRON_SECRET`, signatures webhooks vérifiées, idempotence)                              |
| **Données personnelles, rétention & purge automatique**   | NF-11        | **OK**               | `db-retention`, `db-lot10-rbac-retention` (conservation 3 ans, export & suppression compte client)                                                |

---

## 2. Architecture de défense en profondeur

1. **Base de données (PostgreSQL / Supabase)** :
   - Row Level Security (RLS) activée sur toutes les tables métier.
   - Coûts d'achat isolés dans `product_private` et `variant_costs` (inaccessibles au catalogue public).
   - Bucket `catalog` privé avec liens signés longue durée.
   - Exports CSV/comptables contrôlés côté base (refus serveur pour les rôles non autorisés).
   - Verrouillage comptable par période (`db-period-lock`) : toute correction post-clôture exige une écriture d'ajustement.
2. **Serveur (TanStack Start / Nitro sur Vercel)** :
   - Middleware `requireSupabaseAuth` + contrôle `is_staff()` / permissions granulaires sur toutes les Server Functions d'administration.
   - Mode simulation staging (`src/lib/sms/staging-simulation.test.ts`) empêchant tout envoi réel d'e-mails/SMS hors production.
   - Garde fiscale configurable empêchant l'émission de factures officielles sans matricule fiscal (`fiscal.require_tax_id_for_invoice`).
3. **Sauvegardes (`NF-12`)** :
   - Workflow nocturne chiffré + test mensuel de restauration isolée + alerte automatique 48 h dans le back-office (`db-mfa-sod`).

---

## 3. Actions sécurité restantes avant ouverture au public (Propriétaire)

- [ ] **Passer le dépôt GitHub en privé** (`NF-09`) — actuellement public.
- [ ] **Enrôler le TOTP (MFA)** sur chaque compte admin dans _Admin → Réglages → Sécurité_, puis activer les deux interrupteurs **MFA obligatoire** et **Séparation des tâches** (`NF-08`).
- [ ] **Configurer les secrets GitHub** du workflow de sauvegarde nocturne + bucket dédié et exécuter le premier test de restauration `T-010` (`NF-12`).
- [ ] **Revue de sécurité indépendante** (pentest / audit externe si requis contractuellement, `NF-10`) et validation juridique du registre des sous-traitants (`NF-11`, voir [RUNBOOK-EXPLOITATION-ET-SECURITE.md](./RUNBOOK-EXPLOITATION-ET-SECURITE.md)).
