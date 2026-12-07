# Cahier de tests — Maison Noura

Recette manuelle du système complet. Les règles de calcul et d'accès sont déjà vérifiées par les
tests automatiques (`npx vitest run`) ; la recette manuelle porte surtout sur les **écrans**, les
**intégrations** et les **rôles**. Les références « §  » renvoient au cahier des charges, la colonne
« Auto » au fichier de test qui couvre déjà la règle (— : aucun).

## 0. Préparation

| Point | À faire |
|---|---|
| Environnement | **À choisir avant tout test.** `.env` pointe sur la base de production. Soit un second projet Supabase (recommandé), soit des données marquées `TEST-` en production, archivées ensuite. |
| Migrations | Migrations jusqu'à la dernière appliquées sur l'environnement de test ; version déployée notée (Réglages). |
| Comptes | visiteur (sans compte), client, personnel confirmation, personnel entrepôt, finance, administrateur |
| Données | 1 catégorie avec sous-catégorie ; 3 produits (dont un à variantes) avec coût et stock ; 1 fournisseur ; 1 transporteur |
| Appareils | ordinateur, téléphone Android, iPhone ; français puis arabe |
| Paiements, e-mails, SMS | comptes de test des prestataires. Ne jamais activer une passerelle en mode `sandbox` sur la boutique ouverte au public : un vrai client paierait en mode test. |

Résultat à noter pour chaque cas : **OK**, **KO** (avec capture et heure) ou **Non testé**.

## 1. Argent et stock (priorité 1)

| ID | § | Rôle | Étapes | Résultat attendu | Auto |
|---|---|---|---|---|---|
| ST-01 | 6 | client | commander 2 unités | disponible −2, réservé +2, une seule fois même en cliquant deux fois | `db-e2e` |
| ST-02 | 6 | confirmation | annuler la commande | réservé −2, disponible +2 | `db-e2e` |
| ST-03 | 6 | entrepôt | expédier puis livrer | réservé et stock sortis, mouvements visibles | `db-e2e` |
| ST-04 | 6 | client | commander plus que le stock | refus, aucune commande créée | `db-e2e` |
| ST-05 | 13 | finance | encaisser le COD d'une commande livrée, puis réessayer | une seule écriture ; second essai refusé | `db-e2e` |
| ST-06 | 6 | client puis entrepôt | demander un retour, traiter « revendable » | stock remis une fois, remboursement = prix payé après remise | `db-e2e` |
| ST-07 | 6 | entrepôt | traiter un retour « endommagé » | stock endommagé +1, perte au coût | `db-e2e` |
| ST-08 | 5.4 | entrepôt | Fournisseurs → Retours et avoirs : renvoyer 1 unité endommagée, avoir 40 TND | endommagé −1, avoir « Attendu », total visible dans la prévision de trésorerie | `db-supplier-returns` |
| ST-09 | 5.4 | finance | passer l'avoir à « Soldé », puis tenter un autre statut | plus de bouton ; total attendu diminué | `db-supplier-returns` |
| ST-10 | 10 | admin puis client | coupon 10 % limité à une catégorie ; panier avec un article dedans et un dehors | remise sur le seul article couvert, identique au panier et sur la commande | `db-scoped-coupons` |
| ST-11 | 10 | client | réutiliser un coupon limité à 1 par client avec le même téléphone | refus avec message clair | `db-scoped-coupons` |
| ST-12 | 10 | client connecté | coupon limité + points de fidélité + carte cadeau | total = sous-total − remises + livraison − carte ; soldes diminués une fois | `db-scoped-coupons` |
| ST-13 | 6, 10 | entrepôt | retourner un article de ST-12 | remboursement jamais supérieur au prix payé de la ligne | `db-e2e` (retours) |
| ST-14 | 10 | admin | programmer un prix promo qui commence maintenant | fiche, liste et panier affichent le prix ; la commande le facture | `db-supplier-returns` |
| ST-15 | 10 | admin | annuler la promotion programmée | ancien prix partout, y compris après rechargement de la fiche | `db-supplier-returns` |
| ST-16 | 10 | admin | programmer une fin dans le passé proche, lancer la tâche quotidienne | prix rétabli ; un prix modifié à la main entre-temps est conservé | `db-supplier-returns` |
| ST-17 | 5.3 | achats | frais d'import avec estimation et explication | écart par ligne correct ; coût de revient inchangé par l'estimation | — |
| ST-18 | 5 | achats | bon de commande, double validation, réception partielle puis totale | stock et lots justes, dette une seule fois | `db-e2e` |
| ST-20 | 8 | admin puis client | saisir un poids inclus et un prix par kg ; panier lourd | même frais au panier et sur la commande ; aucun supplément si la livraison est gratuite | `db-weight-fees` |
| ST-21 | 3.5 | admin puis client | activer la précommande sur une variante épuisée avec arrivage 3 ; précommander 2 puis 2 | seconde demande refusée ; stock inchangé | `db-preorders` |
| ST-22 | 3.5 | confirmation | après réception, « Créer la commande » depuis la file | commande au prix du jour, stock réservé une fois, rattachée au client ; à essayer aussi avec la vérification par code activée | `db-preorders` |
| ST-23 | 10 | admin puis 2 navigateurs | lancer un test A/B, accepter la mesure, commander | chaque navigateur compté une fois, commande créditée à sa version ; sans accord, texte ordinaire et rien de compté | `db-experiments` |
| ST-24 | 10, 15.1 | admin puis client | activer la mesure, accepter, commander par un lien `?utm_source=fb&utm_campaign=x` ; saisir `x` et une dépense sur la campagne | conversion et coût d'acquisition affichés ; sans accord rien n'est compté | `db-acquisition` |
| ST-25 | 8 | admin puis client | créer une campagne de livraison à 0 sur une période ; saisir des dimensions sur un produit léger et un prix par kg | livraison offerte pendant la période seulement ; hors campagne, supplément calculé sur le volume | `db-delivery-campaigns` |
| ST-19 | 11.1 | finance | comparer les marges du tableau de bord à un calcul manuel sur 2 commandes | mêmes montants ; complétude affichée | `margin-summary` |

## 2. Parcours boutique

| ID | § | Étapes | Résultat attendu | Auto |
|---|---|---|---|---|
| BQ-01 | 3.3 | recherche, filtres, tri, page 2 | résultats cohérents, aucun doublon entre pages | — |
| BQ-02 | 3.4 | fiche à variantes : changer taille et couleur, zoom | prix, stock et photo suivent la variante | — |
| BQ-03 | 3.3 | Réglages → produits épuisés : tester les trois choix | alerte proposée / sans alerte / absent des listes (fiche toujours accessible) | — |
| BQ-04 | 3.6 | commande COD avec délégation, puis suivi `/track-order` | frais corrects, statut visible | `db-e2e` |
| BQ-05 | 3.6 | commande identique deux fois en moins de 10 minutes | seconde refusée | `db-e2e` |
| BQ-06 | 3.6 | paiement en ligne (bac à sable, environnement de test) : succès, échec, abandon | statut juste ; stock libéré après expiration | `payment-expiry`, `konnect`, `flouci` |
| BQ-07 | 9 | abandon de panier avec et sans consentement | relance seulement avec consentement | `db-e2e` |
| BQ-08 | 17 | bandeau de mesure : accepter, refuser, changer | aucun traceur tiers chargé sans accord | `google-tracking` |
| BQ-09 | 10 | arriver par `/shop?utm_source=instagram&utm_campaign=TEST`, commander | campagne visible dans Analytics ; rien si la mesure est refusée | `attribution` |
| BQ-10 | 9 | `/desinscription` | même message que l'adresse existe ou non | `db-followups` |
| BQ-11 | 17 | exporter puis supprimer son compte | export complet ; suppression conforme | `db-e2e` |

## 3. Administration

| ID | § | Étapes | Résultat attendu | Auto |
|---|---|---|---|---|
| AD-01 | 12 | **Nouvelle commande** (saisie par le personnel) avec et sans code promo | commande créée (cet écran échouait avant le correctif) ; si la vérification du téléphone par code est activée, noter le comportement | `db-scoped-coupons` |
| AD-02 | 22 | import CSV avec un prix invalide, un stock 0, une ligne vide | ligne rejetée listée ; stock 0 conservé | `warehouse-pos` |
| AD-03 | 15.3 | Analytics : filtres transporteur et fournisseur | totaux cohérents avec la liste des commandes | `scope` |
| AD-04 | 15.4 | export CSV puis XLSX, impression PDF | date et filtres présents, nombres exploitables dans le tableur | `csv` |
| AD-05 | 15.1 | taux d'abandon affiché | marqué « estimation » | `abandonment` |
| AD-06 | 9 | rappel daté sur une commande, le terminer | visible dans la file puis disparaît | `db-followups` |
| AD-07 | 5.2 | demande de prix fournisseur, saisir la réponse, accepter | jamais comptée comme dette | `db-followups` |
| AD-08 | 11.1 | tableau de bord : périodes 7, 30, 90 | chiffres et liens de suivi justes | — |
| AD-09 | 18 | Réglages : erreurs serveur après une erreur provoquée en test | erreur listée, sans e-mail ni téléphone | `error-log` |
| AD-10 | 16 | AUDIT TOTAL | score et anomalies explicables | `db-e2e` |

## 4. Accès par rôle (chaque ligne : essayer l'écran et l'URL directe)

| ID | Rôle | Doit réussir | Doit échouer | Auto |
|---|---|---|---|---|
| RO-01 | visiteur | boutique, panier, commande, suivi | `/admin`, commandes d'autrui, coûts | `db-e2e` |
| RO-02 | client | ses commandes, retours, favoris | commandes d'un autre client, `/admin` | `db-e2e` |
| RO-03 | confirmation | file des commandes, appels | coûts d'achat, finances, réglages | `admin-rbac`, `db-e2e` |
| RO-04 | entrepôt | stock, préparation, retour fournisseur | statut d'un avoir, finances | `db-supplier-returns` |
| RO-05 | finance | encaissements, prévision, avoirs, marges | ajustement de stock, rôles | `db-e2e` |
| RO-06 | administrateur | tout, y compris erreurs serveur | écriture directe dans les tables financières | `db-e2e` |

## 5. Écrans, mobile, arabe, accessibilité

Aucun des écrans ajoutés dernièrement n'a encore été ouvert dans un navigateur. Pour chacun :
affichage sur téléphone, mise en page en arabe (de droite à gauche), navigation au clavier, libellés
lus par un lecteur d'écran, messages d'erreur compréhensibles.

| ID | Écran |
|---|---|
| UI-01 | bandeau de consentement |
| UI-02 | tableau de bord (période, marges, suivi) |
| UI-03 | rappels datés (file et commande) |
| UI-04 | fournisseurs : demandes de prix, retours et avoirs |
| UI-05 | fiche produit : prix promotionnel programmé |
| UI-06 | coupons : catégorie, produits, limite par client |
| UI-07 | imports : estimation par frais |
| UI-08 | Analytics : filtres, exports, campagnes |
| UI-09 | Réglages : produits épuisés, erreurs, dernière modification |
| UI-10 | `/desinscription` et politique de confidentialité |
| UI-11 | fiche produit : coupe, mannequin, avis avec taille |

## 6. Tâches planifiées et intégrations

| ID | Test | Résultat attendu | Auto |
|---|---|---|---|
| JB-01 | `GET /api/cron/daily-ops` sans secret puis avec `Authorization: Bearer <CRON_SECRET>` | 401 puis 200 ; relances, promotions programmées, purge des erreurs, AUDIT TOTAL | `db-e2e` (requêtes) |
| JB-02 | `/api/cron/notifications` sans puis avec secret | 401 puis envois en attente traités, commandes en ligne impayées expirées | `payment-expiry`, `notifications` |
| JB-03 | noter quel planificateur appelle `notifications` | `vercel.json` ne planifie que `daily-ops` (05:00 UTC) | — |
| IN-01 | transporteur : création de colis et retour d'état | statuts synchronisés | `carrier-adapters` |
| IN-02 | e-mail et SMS de confirmation | reçus, contenu juste en français et arabe | `templates` |
| IN-03 | sauvegarde puis **restauration** sur un projet vide | données et connexions rétablies | — |
| IN-04 | montée en charge : navigation et commandes simultanées | pas d'erreur, pas de double réservation | — |

## 7. Après la recette

Réactiver la double authentification obligatoire et la séparation des tâches, passer le dépôt en
privé, configurer les secrets de sauvegarde, archiver les données de test, puis refaire ST-05,
ST-18 et RO-03 à RO-06 avec ces protections actives.


## 7. Lot 6 — Fonctions de référence (F-51 à F-61)

| ID | Exigence | Rôle | Étapes | Résultat attendu | Auto |
|---|---|---|---|---|---|
| L6-01 | F-51 | entrepôt / visiteur | Transférer 3 unités vers le magasin B, consulter la fiche produit, puis vendre les 3 unités | La fiche affiche « En stock » pour B puis « Commande 48 h » après vente (ou « Épuisé » si 0 partout) | `db-f51-pos-availability` |
| L6-02 | F-52 | client / admin | Choisir Click & Collect au panier, commander, cliquer « Marquer prête au retrait » en admin | Frais configurés facturés, stock décrémenté sur le bon magasin, date « Disponible à partir de… », 1 seule notification envoyée | `db-lot6-order-b2b-pickup-express` |
| L6-03 | F-53 | admin / client | Définir un supplément express sur Monastir, commander en Express | Tarif zone appliqué, `promised_dispatch_date` visible dans l'e-mail de confirmation et l'écran commande admin | `db-lot6-order-b2b-pickup-express` |
| L6-04 | F-55 | admin / client | Éditer les prix d'un devis dans Hub Référence, cliquer « Envoyer au client », puis « Accepter et commander » dans Mon compte → Mes devis | Totaux recalculés en base, commande créée en 1 clic au prix du devis | `db-lot6-quotes-sav-alerts` |
| L6-05 | F-56 | admin / client pro | Approuver un compte B2B, ajouter un prix négocié sur une variante, commander en paiement à terme (`b2b_terms`), puis encaisser dans Finances → Échéancier B2B | Prix pro affiché en boutique/panier, commande bloquée si plafond dépassé, crédit libéré à l'encaissement | `db-lot6-order-b2b-pickup-express` |
| L6-06 | F-57 | visiteur | Ouvrir une fiche produit (onglets Descriptif / Fiche technique / Avis) puis comparer 2 produits d'une même catégorie et 2 de catégories différentes | Attributs comparés ligne par ligne, avertissement affiché en cas de catégories différentes | — |
| L6-07 | F-58 | visiteur / entrepôt | S'inscrire à une alerte retour en stock sur un produit épuisé, réapprovisionner, vider, réapprovisionner | Notification envoyée exactement une fois | `db-lot6-quotes-sav-alerts` |
| L6-08 | F-60 | client / SAV | Déposer un dossier SAV lié à une commande récente puis changer le statut 2 fois et suivre sur `/sav` | `under_warranty` calculé automatiquement, historique étape par étape affiché et retard signalé | `db-lot6-quotes-sav-alerts` |


## 8. Lot 8 — Commerce, Transporteurs, CRM & Marketing

| ID | Exigence | Rôle | Étapes | Résultat attendu | Auto |
|---|---|---|---|---|---|
| L8-01 | F-33 | admin / client | Créer un pack de 2 produits, vérifier sa marge puis commander le pack | Stock décrémenté sur les 2 composants, prix du pack appliqué, marge calculée | `db-lot8-commerce-crm` |
| L8-02 | F-32 | admin / client | Créer une règle cadeau dès 90 DT, prévisualiser la marge, réclamer sur une commande éligible | Stock du cadeau décrémenté, ligne à 0 DT ajoutée | `db-lot8-commerce-crm` |
| L8-03 | F-31 | staff / admin | Soumettre un prix sous le plancher, puis approuver dans Hub Référence → Partenaires & Approbations | Prix appliqué uniquement après approbation admin | `db-lot8-commerce-crm` |
| L8-04 | F-24 | livraison | Rejouer un échec API transporteur dans la file d'échecs | Statut passe à `resolved`, rejeu supplémentaire sans effet (idempotent) | `db-lot8-commerce-crm`, `aramex-adapter` |
| L8-05 | F-34 / F-36 | admin | Consulter un client 360° puis consulter le rapport partenaires 30 jours | Lecture tracée dans `sensitive_access_logs`, taux de livraison et achats agrégés | `db-lot8-commerce-crm` |
| L8-06 | F-37 / F-38 | marketing | Vérifier l'envoi `eventID` du Pixel et ouvrir `/api/meta-catalog.xml` | `eventID` déterministe identique Pixel/CAPI, flux XML RSS valide en TND | `meta-dedup` |


## 9. Lot 7 — Vitrine, SEO, CMS, Campagnes, Tendances & Imports

| ID | Exigence | Rôle | Étapes | Résultat attendu | Auto |
|---|---|---|---|---|---|
| L7-01 | F-03 | visiteur | Ouvrir une page campagne avec `?lang=ar` et inspecter `<title>`, `og:locale`, `canonical` | Titre/description en arabe, `og:locale=ar_TN`, canonical vers `?lang=ar` | `seo.test` |
| L7-02 | F-14 / F-16 | contenu | Créer un jeton d'aperçu CMS, vérifier la détection des liens cassés, tenter la suppression d'une image utilisée | Jeton valide jusqu'à expiration, image utilisée signalée `in_use=true` | `db-lot7-cms-trends-import`, `broken-links` |
| L7-03 | F-18 / F-19 | visiteur | Consulter les tendances 7 jours, enregistrer un clic recommandation sans puis avec consentement | Refusé sans consentement, enregistré avec consentement | `db-lot7-cms-trends-import` |
| L7-04 | F-11 | produits | Importer un lot de produits avec `import_batch_id` puis lancer `rollback_product_import_batch` | Produits non commandés supprimés, produits déjà commandés archivés | `db-lot7-cms-trends-import` |


## 10. Lot 9 — Exploitation, Alertes, IA, Connecteurs & Finance

| ID | Exigence | Rôle | Étapes | Résultat attendu | Auto |
|---|---|---|---|---|---|
| L9-01 | F-40 | finance / admin | Saisir une charge d'exploitation >= 500 TND, tenter de la valider soi-même puis la faire valider par un second admin | Auto-validation refusée (`dual_validation_requires_second_approver`), validation acceptée par un second valideur | `db-lot9-ops-ai-finance` |
| L9-02 | F-42 / F-43 | admin | Créer un incident opérationnel et enregistrer une vue filtrée | Incident persisté dans `ops_incidents`, vue isolée par `user_id` via RLS | `db-lot9-ops-ai-finance` |
| L9-03 | F-44 / NF-13 | externe | Appeler `GET /api/health` | Réponse JSON 200 `{ ok: true, status: "healthy", checks: { db: "ok" } }` sans secret | — |
| L9-04 | F-45 / F-46 / F-48 | admin | Lancer une simulation dry-run 7 jours et enregistrer un échec puis succès connecteur | Simulation sans mutation, bascule `degraded_mode` puis retour `ok` | `db-lot9-ops-ai-finance`, `safety-guard` |


## 11. Lot 10 — Sécurité, RBAC Exports, Rétention & Exploitation

| ID | Exigence | Rôle | Étapes | Résultat attendu | Auto |
|---|---|---|---|---|---|
| L10-01 | NF-07 (T-007) | finance / livraison / client | Appeler `export_accounting_ledger` et `export_carrier_manifest` avec chaque rôle | Finance autorisé uniquement sur comptabilité, livraison uniquement sur bordereau, client refusé partout, audit tracé | `db-lot10-rbac-retention` |
| L10-02 | NF-10 | utilisateur | Soumettre un fichier HTML renommé en `.jpg` à `validateUploadedBinary` | Rejeté (`unsupported_or_spoofed_binary`) | `file-magic` |
| L10-03 | NF-11 | admin / cron | Exécuter `run_data_retention_purge()` avec des erreurs > 30 j et < 30 j | Seules les lignes expirées sont supprimées | `db-lot10-rbac-retention` |


---

## Preuves de recette T-001 à T-012 (annexe B du cahier des charges)

Ces 12 scénarios sont **exactement** ceux de l'annexe B. Cocher OK ou KO, et joindre la preuve demandée (capture, export, rapport). Toutes les données en production sont des données de test : annuler les commandes de test ensuite. Les scénarios marqués **staging** ne se jouent jamais en production.

| ID | Scénario | Données de test | Étapes | Résultat attendu | Preuve à joindre | Test automatisé existant | Verdict |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **T-001** | Commande client mobile FR | Téléphone (Android ou iPhone), langue FR, 1 produit en stock, ville Tunis, paiement à la livraison | Ouvrir le site sur le téléphone → fiche produit → *Ajouter au panier* → `/cart` → remplir nom, téléphone, adresse → code SMS si demandé → *Valider* ; appuyer deux fois sur *Valider* | Une seule commande créée (référence `WS…`) ; récapitulatif exact : prix, livraison, timbre fiscal inclus dans le total ; e-mail/SMS de confirmation en FR | Capture du récapitulatif + référence de commande | db-e2e (commande, anti-doublon) | [ ] OK / [ ] KO |
| **T-002** | Commande client mobile AR/RTL | Même téléphone, `?lang=ar` (sélecteur de langue) | Refaire T-001 entièrement en arabe ; vérifier menus, fiche, panier, formulaire, page de confirmation, e-mail | Tout est en arabe, de droite à gauche, sans texte FR oublié ni mise en page cassée ; e-mail dans la langue du client | Captures de chaque étape + court rapport des défauts éventuels | seo.test.ts, email/templates.test.ts | [ ] OK / [ ] KO |
| **T-003** | Deux origines pour un SKU | Un même produit (SKU) reçu une fois par un achat IMPORT et une fois par un achat LOCAL, à des coûts différents | Admin → Achats : réceptionner les deux achats → Stock → ouvrir le SKU → onglet lots ; boutique : ouvrir la fiche | Un seul produit côté client ; deux lots distincts avec leur origine et leur coût ; la valorisation et la marge tiennent compte des deux coûts (FIFO) | Export lot/stock du SKU | db-lot1-p0, bi/origin.test.ts | [ ] OK / [ ] KO |
| **T-004** | Réservation simultanée de la dernière unité | **Staging** : une variante avec 10 unités (ou 1 unité pour le cas « dernière ») | `EXPECTED_STOCK=10 node scripts/stock-race-test.mjs 50` sur le staging (50 commandes simultanées) | Exactement 10 commandes acceptées, les autres refusées « stock insuffisant » ; aucune survente ; stock final 0 | Sortie du script + journal des mouvements de stock | db-e2e (stock), scripts/stock-race-test.mjs | [ ] OK / [ ] KO |
| **T-005** | Webhook répété | **Staging** : paiement en ligne en mode sandbox (ou appel manuel du webhook avec la même charge utile) | Envoyer deux fois le même webhook de paiement pour la même commande | Le paiement est enregistré une seule fois ; aucune écriture comptable ni notification en double | Journal des webhooks (idempotence) | routes/api/webhooks.test.ts, db-replay | [ ] OK / [ ] KO |
| **T-006** | Rapprochement COD | 3 commandes de test livrées en paiement à la livraison | Admin → Livraison/Finances : encaisser le COD, saisir la remise du transporteur, puis le reversement | Montants dus, encaissés, remis et reversés cohérents ; restant dû correct ; un second encaissement de la même commande est refusé | Rapport de rapprochement COD exporté | db-e2e (COD), db-shipment-order | [ ] OK / [ ] KO |
| **T-007** | Rôle non autorisé | Un compte staff sans droit finance (ex. préparateur) | Ouvrir les écrans Finances, Exports, Rôles et leurs URL directes ; essayer un export comptable | Accès refusé **côté serveur** (pas seulement masqué à l'écran) ; tentative journalisée | Rapport de sécurité : liste des écrans/URL testés et réponses | db-lot10-rbac-retention, db-roles-v2 | [ ] OK / [ ] KO |
| **T-008** | Publication CMS programmée | Un bloc d'accueil ou une campagne programmé(e) dans 10 minutes, avec date de fin | Admin → Page d'accueil (ou Marketing) : programmer → attendre l'heure → vérifier la boutique → attendre la fin | Publication à l'heure prévue (heure de Tunis) puis retour automatique à la configuration précédente | Historique CMS (versions) + captures avant/pendant/après | db-homepage-versions, db-delivery-campaigns | [ ] OK / [ ] KO |
| **T-009** | Audit avec anomalies connues | Créer 2 ou 3 anomalies volontaires (ex. produit sans image AR, commande COD ancienne non rapprochée) | Admin → Audit total → lancer l'audit | Chaque anomalie est détectée, classée avec la bonne gravité et le bon périmètre ; « non testé » affiché quand un contrôle n'a pas pu tourner | Rapport Audit Total | db-audit-follow-up, db-content-audit | [ ] OK / [ ] KO |
| **T-010** | Restauration de sauvegarde | **Staging** + secrets de sauvegarde configurés (voir le runbook) | GitHub → Actions → lancer *Nightly Encrypted Database Backup*, puis *Monthly Backup Restore Verification* | Archive `.dump.age` déposée dans le bucket ; restauration dans le staging réussie ; nombres de produits et commandes contrôlés ; date visible dans Admin → Système | PV de restauration (journal du workflow + comptes) | db-mfa-sod (alerte 48 h) | [ ] OK / [ ] KO |
| **T-011** | Pic de charge | **Staging** dimensionné comme la production | Suivre `docs/TESTS-DE-CHARGE.md` : scénario nominal puis pic (×5 sur 1 h) | Seuils convenus respectés (p95, taux d'erreur) ; aucune commande perdue ni en double ; aucune survente | Rapport de charge rempli | — (à exécuter) | [ ] OK / [ ] KO |
| **T-012** | Panne transporteur simulée | Connecteur transporteur avec une mauvaise clé (ou URL injoignable) | Admin → Système : *Tester* le transporteur (2 échecs) → passer une commande → l'expédier | La commande est conservée ; l'envoi va dans la file de relance ; un incident est ouvert ; après correction de la clé, *Rejouer* envoie la commande une seule fois | Journal d'incident + file de relance | db-lot8-commerce-crm (file de relance), db-revue-lots-6-10-suite (Point 6) | [ ] OK / [ ] KO |

---

## Tests complémentaires des fonctions V2 (hors annexe B)

| ID | Scénario | Données de test | Étapes (clics) | Résultat attendu | Verdict |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **V-01** | Commande COD standard + timbre fiscal | 1 produit 50 DT, ville Tunis | Ajouter au panier → `/cart` → Remplir formulaire → Valider | Sous-total 50 DT + livraison + timbre 1 DT ; référence `WS...` créée ; stock réservé | [ ] OK / [ ] KO |
| **V-02** | Commande Pack produit (prix serveur) | Pack A (50 DT) + B (30 DT) vendu 65 DT | Fiche produit → *Ajouter le pack au panier* → `/cart` → Commander | 1 ligne groupée au panier (économie 15 DT), sous-total commande = 65 DT, `bundle_id` renseigné | [ ] OK / [ ] KO |
| **V-03** | Cadeau offert automatique sur palier | Règle cadeau dès 90 DT, produit 100 DT | Ajouter produit 100 DT → `/cart` → Commander | Bannière cadeau au panier ; ligne cadeau à 0 DT ajoutée en base ; mouvement `reservation` dans le journal | [ ] OK / [ ] KO |
| **V-04** | Concurrence stock (0 survente) | Variante staging stock = 10 | Lancer `EXPECTED_STOCK=10 node scripts/stock-race-test.mjs 50` sur staging | Exactement 10 succès, 40 `insufficient_stock`, 0 erreur inattendue | [ ] OK / [ ] KO |
| **V-05** | Retrait magasin (Click & Collect) + réservation | Magasin avec 5 unités | Passer cmd retrait 3 u → tenter 2e cmd retrait 3 u → annuler 1re | 1re acceptée (`reserved=3`), 2e refusée (`insufficient_stock_at_pickup`), annulation libère `reserved=0` | [ ] OK / [ ] KO |
| **V-06** | Prix plancher multi-variantes + validation | Produit 3 variantes, coût 600 DT, marge min 15 % (`block`) | Staff `product_manager` met V2 à 620 DT → Enregistrer → *Demander une validation* → Admin valide | Texte/images sauvés ; ligne V2 affichée avec minimum 690 DT ; admin approuve → prix V2 appliqué + audité | [ ] OK / [ ] KO |
| **V-07** | Import produits CSV/Excel + annulation | Fichier 3 nouveaux + 1 SKU existant modifié | Admin → Produits → Importer → *Historique des imports* → *Annuler cet import* | 3 créés supprimés (ou archivés si commandés), 1 modifié restauré à son ancien prix | [ ] OK / [ ] KO |
| **V-08** | Exports protégés par rôle & journalisés | Compte `product_manager` vs `admin` | Tenter export comptable / transporteur / newsletter en `product_manager`, puis en `admin` | Refusé pour `product_manager` ; téléchargé avec BOM UTF-8 (arabe lisible) et ligne dans `sensitive_access_logs` | [ ] OK / [ ] KO |
| **V-09** | Aperçu CMS avant publication (`noindex`) | Article brouillon non publié | Admin → Blog → *Prévisualiser* → vérifier code source HTML + tester mauvais slug | Brouillon visible avec bandeau « Aperçu, non publié » + `<meta name="robots" content="noindex, nofollow">` ; refusé sur un autre article | [ ] OK / [ ] KO |
| **V-10** | Mode dégradé connecteur paiement | Connecteur `online_payment` à 2 échecs (`auth_error` ou 503) | Admin → Système → *Tester* (2 échecs) → ouvrir `/cart` | Badge « Clé refusée » / « Mode dégradé » + incident ouvert ; paiement en ligne masqué au panier, COD disponible | [ ] OK / [ ] KO |
| **V-11** | MFA obligatoire (`aal2`) & Séparation des tâches | 2 comptes admin, MFA enrôlée sur Admin 1 | Activer `security.mfa_required_admin_finance` et `security.enforce_sod` → tester export en `aal1` puis `aal2` | Refus `mfa_aal2_required` en `aal1`, accepté en `aal2` ; créateur ne peut pas approuver sa propre demande | [ ] OK / [ ] KO |
| **V-12** | Sauvegarde chiffrée & restauration staging | Workflow GitHub Actions + bucket externe | Lancer `Nightly Encrypted Database Backup` puis `Monthly Backup Restore Verification` | Archive `.dump.age` déposée, date affichée dans Admin → Système, restauration staging validée | [ ] OK / [ ] KO |
