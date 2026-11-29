# Rapport de revue et de tests — Maison Noura (greenshop)

Date : 29 nov. 2026. Site testé : https://greenshop-drab.vercel.app (compte admin). Commit de référence : `6512c30`.

## 1. Verdict

**Prêt côté code et configuration (CRON_SECRET défini, migrations 0040-0042 appliquées).** Reste à valider hors de ma portée : comptes client/staff, email/paiement/transporteurs réels, arabe/RTL, sauvegardes (section 6).
Le flux métier complet fonctionne en production et aucune faille d'accès n'a été trouvée.

## 2. Tests automatisés (79 tests, 18 fichiers, tous verts)

- Typecheck, build et `npm audit --omit=dev` (0 vulnérabilité) : OK.
- N-to-N sur les vraies migrations rejouées dans PGlite : commande invité, prix côté serveur, réservation et libération du stock, cycle complet (expédition, livraison, finance, COD une seule fois, retour, remboursement, restock), retour endommagé et perte, rejet atomique du sur-stock, annulation client, transitions invalides, isolation RLS, accès anonyme refusé, suivi invité, limiteur de débit, RPC transporteur, requêtes du cron.
- Webhooks (paiement, transporteur, cron) : secret erroné refusé, idempotence, montant différent refusé, périmètre transporteur.

## 3. Tests en production (site réel)

| Zone | Résultat |
|---|---|
| 29 pages admin (dashboard, analytics, produits, clients, livraison, entrepôts, fournisseurs, achats, imports, marketing, promos, influenceurs, blog, IA, automatisations, notifications, avis, studio social, paramètres, stock, finances, retours, POS, catégories) | Chargent toutes, aucune erreur applicative en console |
| 22 routes publiques (boutique, catégories, panier, contact, suivi, blog, CGV, sitemap, robots, flux Meta, webhooks GET) | 200 ; pages inconnues en 404 |
| Commande admin WhatsApp → préparée → expédiée → livrée → COD encaissé → retour créé → reçu → traité (restock) | OK, totaux corrects (227 DT), stock revenu à 11, remboursement 219 DT |
| Vente POS espèces (139 DT, 150 reçus) | OK, monnaie 11 DT, ticket créé, stock −1 |
| Commande client boutique (COD, 67 DT) puis annulation admin | OK, stock libéré |
| Catégories « Test » et « Test2 » | Désactivées, absentes de la boutique |
| En-têtes de sécurité | Présents (nosniff, SAMEORIGIN, etc.) |
| Accès anonyme direct à l'API (clé publique) | `orders`, `inventory`, `finance_entries`, `variant_costs`, `user_roles`, `payment_gateway_settings`… : 401. RPC `update_order_status`, `collect_cod_payment`, `claim_first_admin` : 401. Seules les tables publiques (catalogue, réglages) sont lisibles |

Données de test laissées en base : commande `WS2611-001030` (retournée), `WS2611-001031` (annulée), vente `POS-261129-2346`. Elles apparaissent dans les chiffres.

## 4. Corrigé pendant cette revue

1. Comparaison des secrets webhook/cron en temps constant.
2. Webhook de paiement : idempotent, ignore les commandes annulées/retournées, vérifie le montant si fourni, valeur d'enum invalide corrigée.
3. Envois d'email (`email.functions.ts`) réservés au staff (relais de spam).
4. Cron `daily-ops` : planifié (`vercel.json`), GET/POST aligné, colonnes `abandoned_carts` corrigées (la relance ne tournait jamais).
5. Webhook transporteur : limité au transporteur authentifié ; statut commande via RPC (stock et finance corrects).
6. JSON-LD : échappement de `<`.
7. En-têtes de sécurité dans `vercel.json`.
8. Limitation de débit (IA, newsletter, contact) via `rate_limit_hit` (migration 0040).

## 5. Ce qui manque (à faire par vous)

**Bloquant**
1. ~~Migrations 0040/0041/0042~~ : FAIT (vérifié en prod : `rate_limit_hit` 200, `carrier_apply_order_status` refusé à anon, `track_order` 200 ; 0039 déjà présente).
2. ~~`CRON_SECRET`~~ : FAIT (cron répond 401 avec un mauvais secret, vérifié le 29 nov. 2026).

**Recommandé**
3. Comptes de test client et staff non testés (je ne saisis pas de mots de passe) : faire un passage client (inscription, mes commandes, demande de retour) et staff.
4. Email réel (Resend/Brevo), paiement en ligne réel (Konnect/Flouci/Paymee/ClicToPay) et transporteurs réels non testés : nécessitent des clés et des environnements sandbox.
5. Supprimer ou archiver les commandes de test si elles faussent les rapports financiers.
6. **Sauvegardes : plan gratuit sans backup, à traiter avant le lancement.**
7. Mettre en place un projet Supabase de staging pour tester sans toucher la prod.
7. Limite de débit : elle est par IP, suffisante contre les abus simples, pas contre une attaque distribuée (ajouter Vercel Firewall si besoin).
8. Le score COD baisse fortement après un seul retour (75 → 35) : vérifier que c'est voulu.

## 6. Non vérifié
Marketing (pixel Meta, CAPI), Studio social et IA (nécessitent clés), import CSV réel, impression PDF/étiquettes, performance sous charge.

**Vérifié le 29 nov. 2026 :** arabe/RTL OK sur accueil, panier, contact (`dir=rtl`, texte arabe, aucun débordement horizontal).

**Constat :** le projet Supabase est en plan gratuit : **aucune sauvegarde automatique** (Database > Backups : "Free Plan does not include project backups"). Risque réel de perte de données. Passer en Pro (7 jours de sauvegardes) ou planifier un export `pg_dump` régulier avant d'avoir de vraies commandes.
