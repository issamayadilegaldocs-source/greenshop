# Rapport de revue et de tests — Maison Noura (greenshop)

Date : 29 nov. 2026. Site testé : https://greenshop-drab.vercel.app. Migrations `0040` à `0044` appliquées en production sur Supabase (`msjlwxjsmijwnyywhknf`).

## 1. Verdict

**Prêt pour un lancement COD / Boutique uniquement — PAS encore « Prêt Prod complet ».**

- Tous les **bloquants techniques applicatifs** sont levés (`CRON_SECRET` actif en prod et vérifié `401`/`200`, cycle client complet vérifié, RBAC staff durci en UI + RLS et vérifié `16/16`, mode arabe/RTL vérifié sans débordement, commandes de test archivées avec restitution exacte du stock et exclusion des rapports financiers).
- **Ce qui empêche le verdict « Prêt Prod complet »** (voir section 6) :
  1. **Sauvegardes Supabase inactives** : le projet `msjlwxjsmijwnyywhknf` est sur le plan **Free** (`tier_free`), donc **aucun backup quotidien automatique ni PITR** n'est activé.
  2. **Intégrations externes réelles / sandbox non testées** faute de clés configurées en base ou dans Vercel : e-mails transactionnels (**Resend / Brevo**), paiement en ligne (**Konnect / Flouci / Paymee / ClicToPay** + webhook `x-webhook-secret`), et transporteurs en mode **Live** + webhook `x-carrier-secret` (seul le mode Sandbox transporteur a été testé en prod).

## 2. Tests automatisés (83 tests, 19 fichiers, tous verts)

- `npx tsc --noEmit`, `npm run lint` (0 erreur), build Nitro/Vite et `npm audit --omit=dev` (0 vulnérabilité) : **OK**.
- E2E base de données sur toutes les migrations réelles (`0001` → `0044`) rejouées dans PGlite : commande invité, prix côté serveur, réservation/libération du stock, cycle complet (expédition, livraison, finance, COD idempotent, retour, remboursement, restock), retour endommagé et perte, rejet atomique du sur-stock, annulation client, transitions invalides, isolation RLS, accès anonyme refusé, suivi invité, limiteur de débit (`0040`), RPC transporteur (`0041`), suivi transporteur (`0042`), durcissement RLS staff (`0043`), archivage comptable de commande de test + restitution stock (`0044`), requêtes du cron.
- Webhooks (paiement, transporteur, cron `GET`/`POST` sans header `401` et secret erroné `401`) et matrice RBAC admin (`src/lib/admin-rbac.test.ts`).

## 3. Tests en production (site réel)

| Zone | Résultat | Détails vérifiés |
|---|---|---|
| **Cron `/api/cron/daily-ops` (`CRON_SECRET`)** | **PASS** | `CRON_SECRET` aléatoire (32 octets hex, type `sensitive`) défini en Production dans Vercel. Vérifié en prod : `GET /api/cron/daily-ops` sans header → **`401`** (`unauthorized`) ; avec `Authorization: Bearer <secret>` → **`200`** (`ok: true`, tâches exécutées). |
| **Compte client (`client@weshop.tn` + inscription)** | **PASS** | Inscription (`/auth` → `qa-signup-20261129@weshop.tn`) : `POST /auth/v1/signup` `200`, confirmation par e-mail requise. Accès `/admin/dashboard` bloqué (redirigé vers `/admin-setup`). Commande COD `WS2611-001032` (229 DT) visible dans `/my-orders` puis **annulée par le client** (`Annulée`, stock libéré). Commande COD `WS2611-001033` livrée par staff puis **demande de retour client** (`RT2611-00106`) créée dans `/my-orders` et vérifiée dans `/my-returns` (`Demandé`). 0 erreur console. |
| **Compte staff (`staff@weshop.tn`, `order_manager` + `warehouse_manager`)** | **PASS** (après correctif RBAC) | Barre latérale filtrée aux **11 pages opérationnelles autorisées** uniquement. `/admin/products` strictement en lecture seule (0 bouton créer/modifier/supprimer). **16/16 pages interdites bloquées** en navigation directe (« Accès restreint », 0 donnée exposée, 0 erreur HTTP 4xx/5xx) : `finances`, `analytics`, `settings`, `categories`, `products/<id>`, `ai-writer`, `ai-center`, `automations`, `suppliers`, `purchases`, `imports`, `promos`, `influencers`, `blog`, `marketing`, `social-studio`. RLS base alignée (`0043`). |
| **Mode arabe / RTL** | **PASS** | Bascule FR → AR vérifiée sur `/`, fiche produit, `/cart` et modale de checkout COD (`/cart`) : `dir="rtl"`, `lang="ar"`, prix en `د.ت`, contrôles quantité fonctionnels, **0 débordement horizontal** (`scrollWidth <= viewport`), retour FR `dir="ltr"` OK, 0 erreur console/API. Note : le checkout est une modale sur `/cart` (pas de route `/checkout`) et « Mes commandes » est sur `/my-orders` (pas `/account`). |
| **Transporteurs tunisiens (Mode Sandbox)** | **PASS** (Sandbox) | `GET /api/carrier-webhook` `200` (8 transporteurs TN). Expédition Sandbox First Delivery (`WS2611-001017` → `FD-871498893`), Sync API (`Créé` → `Ramassé`), carte « Suivi Transporteur » affichée sur `/track-order`. |
| **Archivage des commandes de test** | **PASS** | `WS2611-001030`, `WS2611-001031`, `POS-261129-2346` ainsi que les commandes QA `WS2611-001032` et `WS2611-001033` archivées via la RPC `SECURITY DEFINER` `admin_archive_test_order` (`0044`) : **15 écritures comptables archivées**, **+2 unités de stock restituées** (`POS-261129-2346` + `WS2611-001033`), toutes exclues des rapports Finances, BI Analytics, Dashboard et liste Commandes. |
| **Sauvegardes Supabase (PITR / Backups)** | **NON ACTIF (Plan Free)** | Vérifié via l'API organisation Supabase : `plan: "free"` (`tier_free`) → **ni backup quotidien automatique ni PITR**. |
| **Intégrations externes (clés sandbox / live)** | **NON TESTÉ** | Vérifié dans Vercel env + tables Supabase : aucune clé configurée pour Resend/Brevo, Konnect/Flouci/Paymee/ClicToPay (`is_enabled: false`, sans `webhook_secret`) ni tokens/secrets live transporteurs (`x-carrier-secret`). Envoi d'e-mails réels, paiements en ligne réels et webhooks live : **non testés**. |
| **29 pages admin (compte admin) & 22 routes publiques** | **PASS** | Chargement 200, 0 erreur console, en-têtes sécurité actifs, accès anonyme refusé (401) sur tables privées et RPC métier. |

## 4. Corrigé pendant la revue et la mise en pré-production

1. Comparaison des secrets webhook/cron en temps constant (`safeEqual`).
2. Webhook de paiement : idempotent, ignore les commandes annulées/retournées, vérifie le montant si fourni, valeur d'enum corrigée.
3. Envois d'e-mail (`email.functions.ts`) réservés au staff.
4. Cron `/api/cron/daily-ops` : `CRON_SECRET` défini en Production Vercel (32 octets hex, `sensitive`), `GET` et `POST` exigent tous deux `Authorization: Bearer <CRON_SECRET>` (`401` sans header, `200` avec secret).
5. Webhook transporteur : limité au transporteur authentifié ; statut commande via RPC `carrier_apply_order_status` (`0041`) ; suivi client enrichi directement par `public.track_order` (`0042`).
6. JSON-LD (échappement `<`), en-têtes de sécurité (`vercel.json`), limitation de débit IA/newsletter/contact (`0040`).
7. **Durcissement RBAC staff complet** (`src/lib/admin-rbac.ts`, `AdminShell.tsx`, `products.index.tsx`, `products.$productId.tsx`, migration `0043_tighten_staff_rls_permissions.sql`) : filtrage dynamique du menu admin, garde de route avant montage (supprime la race condition sur la fiche produit et les appels API non autorisés), et restriction RLS par permission sur `email_provider_settings`, `blog_posts`, `cms_pages`, `promotions`, `flash_sales`, `influencer_partners`, `marketing_campaigns`, `automation_workflows`, `ai_approvals`, `ai_usage_logs`, `suppliers`, `purchase_orders`, `import_shipments`.
8. **Archivage comptable des commandes de test + défaut `tax_settings`** (`0044_archive_test_orders.sql`) : colonnes `archived_at` sur `orders` et `finance_entries`, RPC admin `admin_archive_test_order` (restitue le stock net + archive les écritures), filtres `archived_at IS NULL` sur Finances/BI/Dashboard/Commandes, et initialisation de `tax_settings (id = 1)` (supprime les HTTP `406` sur le détail commande).

## 5. Ce qui manque avant un verdict « Prêt Prod complet »

**Indispensable avant trafic réel important**
1. **Activer les sauvegardes Supabase** : passer l'organisation `livraison` (`msjlwxjsmijwnyywhknf`) au plan **Supabase Pro** (backups quotidiens automatiques) + **PITR** si volume critique, ou mettre en place un `pg_dump` chiffré planifié hors-site.
2. **Tester avec de vraies clés sandbox/production les connecteurs externes que vous souhaitez activer** :
   - **E-mails transactionnels** : ajouter clé API **Resend** ou **Brevo** (et domaine vérifié SPF/DKIM), puis tester confirmation commande + relance panier abandonné.
   - **Paiement en ligne TN** (si activé au-delà du COD) : renseigner clé API + `webhook_secret` Konnect / Flouci / Paymee / ClicToPay et valider un paiement sandbox + callback `POST /api/payment-webhook` (`x-webhook-secret`).
   - **Transporteurs TN en mode Live** : saisir le token API + `webhook_secret` dans `/admin/delivery` → *Connecteurs API TN*, puis tester création de colis Live, sync API et callback `POST /api/carrier-webhook` (`x-carrier-secret`).

**Recommandé (non bloquant)**
3. Supprimer le compte d'inscription QA non confirmé `qa-signup-20261129@weshop.tn` depuis le tableau de bord Supabase Auth (*Authentication → Users*).
4. Mettre en place un projet Supabase de **staging** séparé pour les futurs tests.
5. Limite de débit : par IP (suffisant contre les abus simples ; ajouter Vercel Firewall si besoin contre une attaque distribuée).
6. Score COD : chute forte après un seul retour (`75 → 35`) — confirmer que ce seuil correspond à votre politique commerciale.

## 6. Non vérifié (hors périmètre ou clés absentes)
- E-mails réels (Resend/Brevo), paiements en ligne réels (Konnect/Flouci/Paymee/ClicToPay) et webhooks live (`x-webhook-secret`, `x-carrier-secret`) : **non testés** (aucune clé configurée).
- Marketing (pixel Meta, CAPI), Studio social et IA (clés absentes en prod), import CSV massif, impression PDF/étiquettes physiques, tests de charge.

## 7. Passage « démo client » (29 nov. 2026, site réel, compte admin)

Parcours testés sans bug : fiche produit (22/22 en 200, prix, images, JSON-LD), ajout au panier, code promo `BIENVENUE10` (−10 % exact), validation du formulaire de commande, commande COD (WS2611-001034, 205,100 DT), suivi public avec historique, cycle admin complet (confirmer, préparer, expédier, livrer, encaisser COD), stock décrémenté, POS, édition produit, finances, clients, stock. Aucune erreur console applicative.

Points à traiter avant une démo :
1. **Données de test visibles** : 32 commandes actives, toutes de test (`[E2E-…]`, `POS-…`, WS2611-001034). Le tableau de bord et les finances affichent ~2 M DT de CA fictif ; le CRM contient « QA Admin Lifecycle », « Test QA Client », etc. À archiver (`admin_archive_test_order`) ou à remplacer par un jeu de données de démonstration.
2. **Facture** : « NET À PAYER » = 206,100 DT (timbre fiscal 1 DT ajouté) alors que le client paie 205,100 DT à la livraison. Décision fiscale à prendre : inclure le timbre dans le total commande ou le retirer de la facture.
3. **Facture** : le matricule fiscal est vide, la facture imprime « À renseigner dans Finances → Fiscalité ». Le renseigner avant toute impression.
4. Non testés : boutons Facture PDF / Bon de livraison / Étiquette (ouvrent la boîte d'impression ; calculs vérifiés par test), affichage mobile.
