# Recette du cahier des charges — Maison Noura Ultimate V2

*Mise à jour : 7 décembre 2026. Une ligne par exigence du PRD « Maison Noura V2 » (F-01 à F-61, NF-01 à NF-21), mêmes numéros et intitulés. Dernière migration : 0178. Typecheck OK, 481 tests automatisés verts.*

Statuts : **Fait** = écran + règle serveur + test automatisé vert · **Partiel** = une partie manque (voir « Reste ») · **À exécuter** = code prêt, preuve pas encore faite (charge, mesure, vérification à l'écran) · **Action propriétaire** = compte, saisie ou activation à faire par le propriétaire · **Hors code** = choix d'un prestataire.

Les preuves manuelles T-001 à T-012 (annexe B du cahier des charges) sont décrites dans `docs/CAHIER-DE-TESTS.md`.

**Bilan** : Fait 50 · Partiel 16 · À exécuter 7 · Action propriétaire 8 · Hors code 1 (sur 82).

## 1. Exigences fonctionnelles (F-01 à F-61)

| Code | Exigence | Priorité | Statut | Où le vérifier | Test automatisé | Reste |
|---|---|---|---|---|---|---|
| F-01 | Navigation catégories, collections, nouveautés, promos ; header et footer complets | P0 | **À exécuter** | Boutique : menu, `/shop`, pied de page | app-routing.test.tsx, db-nav-links | Parcours à jouer sur Android, iOS et ordinateur (T-001) |
| F-02 | FR/AR distincts, RTL natif partout, e-mails compris | P0 | **Partiel** | Boutique `?lang=ar`, e-mails FR/AR | seo.test.ts, email/templates.test.ts | T-002 à jouer ; documents imprimés à vérifier sur papier |
| F-03 | URLs et métadonnées SEO par langue, hreflang | P0 | **Fait** | Balises hreflang/canonical par langue (rendu serveur) | growth/seo.test.ts | — |
| F-04 | Accueil à blocs configurables, ordre, visibilité, programmation (heure de Tunis) | P0 | **Fait** | Admin → Page d'accueil (blocs, ordre, programmation) | db-homepage-versions, db-home-drafts, home-config.test.ts | — |
| F-05 | Preuves de confiance réelles uniquement | P0 | **Action propriétaire** | Admin → Configuration (identité légale) ; garde facture | db-mfa-sod (fiscal.require_tax_id_for_invoice) | Saisir les vraies coordonnées et le matricule |
| F-06 | Fiche produit complète, galerie, zoom, vidéo, avis vérifiés, compléments | P0 | **Fait** | Fiche produit (galerie, vidéo, avis, compléments) | db-product-views, video-embed.test.ts | Origine/avertissements de compatibilité : champ à remplir par produit |
| F-07 | Panier persistant, checkout court, achat invité, validation téléphone, anti-doublon | P0 | **Fait** | `/cart` : invité, OTP téléphone, anti-doublon | db-e2e | — |
| F-08 | Compte client : commandes, suivi protégé, adresses, favoris, retours | P0 | **Fait** | Mon compte : commandes, suivi, adresses, favoris, retours | db-e2e | — |
| F-09 | Recherche tolérante, synonymes FR/AR, filtres, tris, état vide avec alternatives | P0 | **Fait** | Recherche, synonymes, filtres, état vide | db-search-terms, db-search-misses | — |
| F-10 | Référentiel produit unique, attributs par catégorie, variantes, détection des doublons | P0 | **Fait** | Admin → Produits (attributs, variantes, doublons) | db-e2e, lot1.test.ts | — |
| F-11 | Import/export CSV/XLSX avec aperçu, rapport d'erreurs, modification groupée journalisée | P0 | **Fait** | Admin → Produits → Import + Historique des imports (annulation) | db-revue-lots-6-10-suite (Point 2), excel-products.test.ts | — |
| F-12 | États brouillon, à valider, prêt, publié, suspendu, épuisé, archivé | P0 | **Fait** | Admin → Produits (états) | db-e2e | Circuit d'approbation distinct non demandé |
| F-13 | Pages et éléments administrables (header, footer, menus, pages, pop-ups) | P0 | **Partiel** | Admin → Page d'accueil, menus, pages | db-nav-links | Contenu par appareil non disponible |
| F-14 | Éditeur : aperçu FR/AR et mobile/ordinateur, brouillon, versions, restauration, publication programmée | P1 | **Fait** | Éditeurs accueil/pages/blog/campagnes → Prévisualiser (lien `?preview=`) | db-revue-lots-6-10-suite (Point 5), db-homepage-versions | Pas d'autosave ni undo/redo |
| F-15 | Calendrier de campagnes, landing, priorités, arrêt automatique, retour au thème précédent | P1 | **Fait** | Admin → Marketing (campagnes, restauration du thème) | db-delivery-campaigns, db-lot7-cms-trends-import | — |
| F-16 | Médiathèque : dossiers, recherche, usages, ALT FR/AR, WebP/AVIF, recadrage | P1 | **Partiel** | Médiathèque (usages, contrôle avant suppression) | db-media, db-media-meta | Recadrage et WebP/AVIF : service de transformation d'images à choisir |
| F-17 | Thèmes et tokens de design, modifications prévisualisées et annulables | P1 | **Partiel** | Admin → Thèmes | themes.test.ts | Tokens de design complets non faits |
| F-18 | Smart merchandising : blocs dynamiques, exclusion des indisponibles, verrouillage, journal | P1 | **Fait** | Accueil : bloc Tendances ; merchandising | db-merchandising, db-lot7-cms-trends-import | — |
| F-19 | Recommandations similaires, complémentaires, panier ; mesure clics et conversions | P2 | **Fait** | Blocs de recommandations + mesure clics | db-recommendations, db-lot7-cms-trends-import | Personnalisation avancée (P2) |
| F-20 | Paiement : statut séparé, webhooks vérifiés, idempotence, sandbox avant production | P0 | **Hors code** | Adaptateurs Konnect/Flouci/Paymee | payments/konnect.test.ts, flouci.test.ts, webhooks.test.ts | Choisir un prestataire, tester en sandbox |
| F-21 | COD : attendu, encaissé, remis, reversé, restant dû ; tentatives de contact ; score explicable | P0 | **Fait** | Admin → Livraison/Finances (COD) | db-e2e, db-shipment-order | Coefficients du score à valider |
| F-22 | Totaux recalculés côté serveur (prix, remises, frais, arrondis) | P0 | **Fait** | Calcul serveur (`create_order`) | db-e2e, db-revue-lots-6-10-suite (Point 1) | — |
| F-23 | Workflow de commande configurable, fiche complète, notes internes, actions groupées, documents imprimables | P0 | **Fait** | Admin → Commandes ; timbre inclus dans le total | db-e2e | — |
| F-24 | Transporteurs : expédition, étiquette, suivi, retours, COD, incidents | P1 | **Fait** | Admin → Livraison (Aramex, file de relance, incidents) | aramex-adapter.test.ts, carrier-adapters.test.ts, db-lot8-commerce-crm | API First Delivery/Navex : identifiants à fournir |
| F-25 | Retours (RMA) : demande, décision, contrôle qualité, remise en stock après validation | P1 | **Fait** | Retours (demande, décision, contrôle) | db-e2e, db-refund-admin | — |
| F-26 | Circuits IMPORT et LOCAL séparés, devises, documents, réceptions partielles | P0 | **Fait** | Admin → Achats/Imports | db-lot1-p0 | — |
| F-27 | Landed cost par SKU et lot, répartition des frais, estimé contre réel, taux figé | P0 | **Fait** | Admin → Imports (landed cost) | erp/landed-cost.test.ts, db-lot1-p0 | — |
| F-28 | Vue direction import, local et consolidée sans double comptage | P0 | **À exécuter** | Admin → Analytics (vue import/local/consolidée) | bi/origin.test.ts | À vérifier à l'écran (T-003) |
| F-29 | Lots, stocks distingués, mouvements historisés, concurrence, inventaires, quarantaine | P0 | **Fait** | Admin → Stock (lots, mouvements, inventaire, quarantaine) | db-blind-count, db-quarantine | Simultanéité réelle : T-004 sur staging |
| F-30 | Valorisation FIFO documentée et appliquée | P0 | **Fait** | Valorisation FIFO (allocation des lots) | db-lot1-p0, db-revue-lots-6-10 | — |
| F-31 | Pricing : coût, marge, seuil minimum configurable (montant, marge, alerte ou blocage), alerte marge négative, historique avec motif et approbation | P1 | **Fait** | Fiche produit (blocage multi-variantes) + Opérations (validation) | db-price-floor, db-revue-lots-6-10-suite (Point 8), db-mfa-sod | — |
| F-32 | Promotions : coupons, quotas, cumul, conflits, aperçu de marge, cadeaux, livraison offerte | P1 | **Fait** | Panier (bannière cadeau) ; Admin → Promos | db-finitions-4 (Point 2), db-scoped-coupons, discount-simulation.test.ts | — |
| F-33 | Bundles vendus en boutique avec stock et marge ; fidélité créditée à la livraison | P1 | **Fait** | Fiche produit (packs) ; prix calculé par la base | db-revue-lots-6-10-suite (Point 1) | — |
| F-34 | Fiche client 360°, segments transparents, fusion, journal de consultation | P1 | **Fait** | Admin → Clients (fiche 360, journal de consultation) | db-revue-lots-6-10, db-crm | — |
| F-35 | Tickets : catégories, priorité, SLA, modèles FR/AR, satisfaction, réponses IA validées | P1 | **Fait** | Admin → Support | db-support-quality, db-knowledge-base | — |
| F-36 | Avis vérifiés et modérés, enquêtes après livraison, rapports | P1 | **Partiel** | Avis, enquêtes, rapports partenaires | db-lot8-commerce-crm | Rapports à vérifier avec de vraies données |
| F-37 | Marketing : campagnes, Meta Pixel/CAPI, déduplication, attribution, CAC, ROAS | P1 | **Action propriétaire** | Admin → Marketing (Meta Pixel/CAPI, ROAS) | meta-dedup.test.ts, attribution.test.ts | Renseigner Pixel ID et token Meta |
| F-38 | Omnicanal : source de chaque commande, identifiant central, opérateur tracé | P1 | **Partiel** | Source de commande, POS, commandes manuelles | db-cash-register | Synchro catalogue réseaux sociaux absente |
| F-39 | Panier abandonné, réactivation, A/B, tunnel visite à livraison | P1 | **Fait** | Paniers abandonnés, A/B, tunnel | db-experiments, bi/funnel.test.ts | Envois réels : comptes e-mail/SMS |
| F-40 | Finance : recettes, dépenses, rapprochements, clôture de période, double validation, exports | P0 | **Fait** | Admin → Finances (clôture, double validation dépenses) | db-period-lock, db-lot9-ops-ai-finance, db-mfa-sod | — |
| F-41 | Executive Dashboard : CA, commandes, marge, stock, COD, marketing, comparaisons | P1 | **Fait** | Tableau de bord direction | finance-bi.test.ts, business-intelligence.test.ts | Dictionnaire des KPI à compléter |
| F-42 | Daily Command Center : alertes avec gravité, responsable, statut ; assigner et clôturer | P1 | **Fait** | Admin → Système (incidents automatiques et manuels) | db-revue-lots-6-10-suite (Point 6) | — |
| F-43 | Back-office : recherche globale, vues enregistrées, écrans par rôle, erreurs avec identifiant | P1 | **Fait** | Vues enregistrées (Commandes, Produits, Clients, Support) | db-revue-lots-6-10 | — |
| F-44 | Supervision Supabase et Vercel : santé, quotas, déploiements, coûts, maintenance | P1 | **Partiel** | `/api/health`, Admin → Système | db-system-usage | Déploiements/bande passante Vercel : jeton API à fournir ; moniteur externe à brancher |
| F-45 | Automatisations déclencheur, conditions, actions ; simulation, historique, rejeu sans doublon | P1 | **Fait** | Admin → Automatisations (Simuler) | db-automations, db-replay | — |
| F-46 | IA : assistants boutique, produit, analyse, stock, marketing, support ; budget, journal, désactivation, validation humaine | P2 | **Fait** | Centre IA (budget, journal, mention « suggestion IA ») | ai/safety-guard.test.ts, ai-eval-suite.test.ts | — |
| F-47 | Audit Total : 12 périmètres, format de constat, rapport quotidien, « non testé » affiché | P0 | **Fait** | Admin → Audit total | db-audit-follow-up | — |
| F-48 | Intégrations : fiche par connecteur, test, dernière synchro, mode dégradé | P1 | **Fait** | Admin → Système (test réel par connecteur, mode dégradé) | ops/connector-health.test.ts, db-revue-lots-6-10-suite (Point 3) | — |
| F-49 | Édition visuelle guidée : choisir et ajuster un thème avec aperçu en direct, modifier un bloc en cliquant dessus depuis la page, bibliothèque de sections prêtes, annuler/rétablir, aperçu mobile/ordinateur et FR/AR côte à côte, aide contextuelle | P1 | **Partiel** | Admin → Thèmes / édition de l'accueil | themes.test.ts | Aperçu en direct complet à finir |
| F-50 | Un seul écran « Configuration » regroupe tous les réglages des modules, organisé selon les 6 domaines du §16.1, avec recherche, valeur par défaut affichée, bouton « rétablir la valeur par défaut », droits par rôle, journal (qui, quand, ancienne et nouvelle valeur) et aperçu de l'effet avant enregistrement | P1 | **Fait** | Admin → Configuration (réglages centralisés) | config-center.test.ts, db-lot2-config | — |
| F-51 | Disponibilité par point de vente sur la fiche produit (en stock, commande 48 h, épuisé) et délai d'expédition en ligne | P1 | **Fait** | Fiche produit : disponibilité par magasin | db-f51-pos-availability, db-revue-lots-6-10 | — |
| F-52 | Retrait en magasin (click & collect) avec choix du point de retrait | P1 | **Fait** | Panier : retrait en magasin (réservation par magasin) | db-lot6-order-b2b-pickup-express, db-revue-lots-6-10-suite (Point 7) | — |
| F-53 | Choix de livraison standard ou express et promesse « expédié sous 24 h » | P1 | **Fait** | Panier : livraison express | db-review-fixes, db-lot6-order-b2b-pickup-express | — |
| F-54 | Paiement en plusieurs fois affiché sur la fiche (3, 6, 9, 12 mois et plus) via banques ou organismes partenaires | P2 | **Partiel** | Fiche produit : paiement en plusieurs fois (affichage) | commerce/reference-features.test.ts | Partenaire bancaire à choisir |
| F-55 | Demande de devis depuis la fiche ou le panier, suivi et conversion en commande | P1 | **Fait** | `/devis` + conversion en commande | db-lot6-quotes-sav-alerts, db-review-fixes | — |
| F-56 | Espace entreprise : compte professionnel, prix ou remises par client, paiement à terme | P2 | **Fait** | `/espace-entreprise`, prix B2B, paiement à terme | db-lot6-order-b2b-pickup-express | — |
| F-57 | Fiche produit en onglets (descriptif, fiche technique, avis) générée depuis les attributs ; comparateur côte à côte | P1 | **Fait** | Fiche produit en onglets, comparateur | commerce/reference-features.test.ts | — |
| F-58 | Alerte de retour en stock et précommande quand seul le fournisseur a le produit | P1 | **Fait** | Alerte retour en stock, précommande | db-preorders, db-lot6-quotes-sav-alerts | — |
| F-59 | Page « Nos points de vente » avec adresses, horaires, téléphones, carte, SAV et service entreprise | P1 | **Action propriétaire** | `/points-de-vente` | db-f51-pos-availability | Saisir les vrais magasins (adresses, horaires) |
| F-60 | SAV et garantie : durée affichée sur la fiche, dépôt et suivi d'une réparation | P2 | **Fait** | `/sav` : dépôt et suivi de réparation, garantie | db-lot6-quotes-sav-alerts | — |
| F-61 | Opérations commerciales datées multi-catégories avec badge de remise (montant ou %), prix barré, sélection dédiée et commande par téléphone | P1 | **Fait** | Opérations commerciales, badges montant ou % | commerce/reference-features.test.ts, db-delivery-campaigns | — |

## 2. Exigences non fonctionnelles (NF-01 à NF-21)

| Code | Exigence | Priorité | Statut | Où le vérifier | Test automatisé | Reste |
|---|---|---|---|---|---|---|
| NF-01 | Environnements dev, staging et production séparés, secrets distincts | P0 | **Action propriétaire** | Scripts et doc staging, bandeau, mode simulation | env-mode.test.ts, sms/staging-simulation.test.ts | Créer le projet Supabase de staging et l'environnement Vercel Preview |
| NF-02 | Migrations versionnées, revues, réversibles ; déploiement avec smoke tests et rollback | P0 | **Partiel** | Migrations une par une, CI GitHub, smoke `/api/health` | CI (.github/workflows/ci.yml) | Historique distant incomplet pour 0101–0138 ; rollback documenté dans le runbook |
| NF-03 | Intégrité : transactions atomiques, idempotence, contraintes, file d'échec | P0 | **Fait** | Transactions, idempotence, file d'échec | db-e2e, db-replay, webhooks.test.ts | Sous charge : T-011 |
| NF-04 | Charge 500 000 vues et 500 commandes/jour : nominal, pic, endurance, dégradation externe, import massif | P0 | **À exécuter** | `scripts/load-test.mjs`, `docs/TESTS-DE-CHARGE.md` | — | Lancer la charge sur le staging (T-011) |
| NF-05 | Core Web Vitals LCP ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1 ; images WebP/AVIF | P1 | **À exécuter** | Mesure Lighthouse | — | Mesurer en production ; WebP/AVIF dépend de F-16 |
| NF-06 | Accessibilité : clavier, focus, labels, contrastes, lecteur d'écran | P1 | **Partiel** | Lighthouse accessibilité 96 | — | Audit manuel clavier/lecteur d'écran |
| NF-07 | RBAC et RLS testés par rôle, moindre privilège | P0 | **Fait** | Exports et RPC protégés par rôle en base | db-lot10-rbac-retention, db-roles-v2, db-revue-lots-6-10-suite (Point 4) | — |
| NF-08 | MFA pour les comptes privilégiés, comptes nominatifs | P0 | **Action propriétaire** | MFA aal2 côté serveur sur toutes les opérations sensibles + séparation des tâches | db-mfa-sod, db-e2e (séparation remboursements) | Enrôler sa MFA puis activer les deux réglages |
| NF-09 | Secrets jamais exposés au navigateur, aux logs ni au dépôt | P0 | **Action propriétaire** | Aucun secret dans le code | — | Passer le dépôt GitHub en privé |
| NF-10 | Protection injections, XSS, CSRF, brute force ; rate limiting ; scan des dépendances | P0 | **Partiel** | Rate limiting, validation des fichiers | db-rate-limit-scopes, security/file-magic.test.ts | Revue de sécurité indépendante |
| NF-11 | Données personnelles : consentements, durées de conservation, accès et suppression | P0 | **Fait** | Durées de conservation et purge automatique | db-retention, db-lot10-rbac-retention | Registre des sous-traitants à valider |
| NF-12 | Sauvegardes automatiques, restauration testée, RPO ≤ 24 h, RTO ≤ 4 h | P0 | **Action propriétaire** | Workflow de sauvegarde nocturne + test de restauration mensuel | db-mfa-sod (alerte 48 h) | Ajouter les secrets GitHub et un bucket ; dépôt privé (T-010) |
| NF-13 | Observabilité : logs corrélés, alertes, surveillance de disponibilité externe | P1 | **Partiel** | Incidents, `/api/health` | ops/error-log.test.ts, ops/daily-alerts.test.ts | Brancher un moniteur externe sur `/api/health` |
| NF-14 | Montants en précision adaptée, UTC stocké, affichage Africa/Tunis | P0 | **Fait** | numeric(12,3), UTC stocké, affichage Africa/Tunis | db-period-lock | — |
| NF-15 | Livrables : code dans un dépôt du propriétaire, architecture, dictionnaire, API, guides par rôle, licences | P0 | **Partiel** | docs/ | — | Rapports de charge, sécurité et restauration à produire |
| NF-16 | Formation par rôle, manuel des tâches quotidiennes, runbooks (déploiement, rollback, incident, restauration, secrets), accès propriétaire à tous les comptes, export intégral et réversibilité | P0 | **Partiel** | Guides et runbooks | — | Formation par rôle à organiser |
| NF-17 | Pages catalogue, catégories et fiches servies depuis le cache CDN, invalidées à chaque changement de prix ou de stock | — | **À exécuter** | Cache serveur ; stratégie CDN dans docs/TESTS-DE-CHARGE.md | — | Mesurer le taux de cache pendant la charge |
| NF-18 | Images redimensionnées et servies en WebP/AVIF par CDN, poids moyen d'une page ≤ 1,5 Mo | — | **Partiel** | Images | — | Service de transformation d'images à choisir (voir F-16) |
| NF-19 | Base : pool de connexions, index sur toutes les requêtes du parcours d'achat, aucune requête catalogue de plus de 100 ms au p95 | — | **À exécuter** | Index du parcours d'achat | — | Mesurer les requêtes lentes pendant la charge |
| NF-20 | Recherche et filtres tiennent 3 recherches par session au pic sans dégrader le checkout | — | **À exécuter** | Recherche | — | Mesurer le p95 pendant la charge |
| NF-21 | Offres Supabase et Vercel adaptées à un usage commercial et dimensionnées pour la bande passante, les fonctions et les connexions mesurées | — | **Action propriétaire** | Offres Supabase et Vercel | — | Passer aux offres payantes selon le rapport de charge |
