# Problèmes constatés, à corriger plus tard

Source : passage de test complet sur la production (https://greenshop-drab.vercel.app), 29 nov. 2026. Priorité : P1 = à corriger avant une démo ou une vente, P2 = bientôt, P3 = confort.

## P1 — avant démo / vente

| #   | Problème                                                  | Où                                                                                                                                                          | Détail                                                                                                                                                                                                     | Correction proposée                                                                                                                       |
| --- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Le CRM compte les commandes archivées**                 | `src/routes/_authenticated/admin/customers.tsx:159`                                                                                                         | Après archivage des commandes de test, la page Clients affiche toujours « Emna Admin : 16 commandes, 2 578,950 DT » et « Client Comptoir : 4 commandes ». La requête `orders` ne filtre pas `archived_at`. | Ajouter `.is("archived_at", null)` à la requête.                                                                                          |
| 2   | **Autres lectures de `orders` sans filtre `archived_at`** | `ai-center.functions.ts:52`, `ops-api.ts:109`, `influencers-api.ts:89`, `notifications.tsx:86`, `ai-assistant.functions.ts:138`, `carrier.functions.ts:179` | Les chiffres IA, influenceurs et notifications incluent les commandes archivées. Seuls dashboard, finances, BI et liste des commandes sont filtrés.                                                        | Filtrer `archived_at is null` partout, ou créer une vue `orders_active`.                                                                  |
| 3   | **Facture : net à payer ≠ montant COD**                   | `src/lib/ops/tunisia-ops.ts` (`computeTunisianInvoiceTax`)                                                                                                  | Pour la commande WS2611-001034 : facture « NET À PAYER 206,100 DT » (timbre fiscal 1 DT ajouté), alors que le client paie 205,100 DT.                                                                      | Décision fiscale : inclure le timbre dans le total de la commande, ou le retirer du net de la facture.                                    |
| 4   | **Matricule fiscal vide sur la facture**                  | Finances → Fiscalité, `tunisia-ops.ts:153`                                                                                                                  | La facture imprime « À renseigner dans Finances → Fiscalité ».                                                                                                                                             | Renseigner le matricule avant toute impression ; bloquer l'impression si vide.                                                            |
| 5   | **Aucune sauvegarde de la base**                          | Supabase plan Free                                                                                                                                          | « Free Plan does not include project backups ».                                                                                                                                                            | Passer en Pro, ou activer `.github/workflows/db-backup.yml` (secrets `SUPABASE_DB_URL`, `BACKUP_PASSPHRASE`) et passer le dépôt en privé. |
| 6   | **Dépôt GitHub public**                                   | GitHub                                                                                                                                                      | Schéma de base et rapports visibles par tous. Aucun secret trouvé sur 400 commits.                                                                                                                         | Passer en privé.                                                                                                                          |

## P2

| #   | Problème                                   | Détail                                                                                                                                   | Correction proposée                                                          |
| --- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| 7   | Clients de test dans le CRM                | « QA Admin Lifecycle », « Test QA Client », « QA Inscription », « Emna Admin » (compte admin utilisé comme client), « Client Comptoir ». | Archiver/supprimer ces contacts (suppression irréversible : à valider).      |
| 8   | Ajustement de stock de test                | Friteuse AirPure vert sauge : +1 ajouté pendant le test (stock 10 au lieu de 9).                                                         | Remettre à 9 via Stock → Ajuster (retrait, motif « correction test »).       |
| 9   | Coordonnées de contact factices            | Page contact : +216 70 000 021, bonjour@maisonnoura.tn.                                                                                  | Mettre les vraies coordonnées du client dans Paramètres.                     |
| 10  | Pas de bouton d'archivage dans l'interface | `admin_archive_test_order` n'existe qu'en RPC. L'archivage a été fait en SQL.                                                            | Ajouter un bouton « Archiver (test) » sur le détail commande, réservé admin. |
| 11  | Score COD chute après un retour            | Observé 75 → 35 après un seul retour.                                                                                                    | Vérifier que c'est voulu (règle métier).                                     |
| 12  | Message de test dans le formulaire contact | MSG-DADF1F « TEST DEMO Contact ».                                                                                                        | Supprimer dans l'admin.                                                      |

## P3

| #   | Problème                                           | Détail                                                                                                     |
| --- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 13  | POS : le ticket en cours n'est pas fixe à l'écran  | Quand le catalogue est défilé, le panneau « Ticket en cours » sort de l'écran. Rendre le panneau `sticky`. |
| 14  | Boutons Facture PDF / Bon de livraison / Étiquette | Ouvrent la boîte d'impression ; non vérifiés visuellement (calculs vérifiés par test).                     |

## Non testé (nécessite clés, comptes ou matériel)

Email réel (Resend/Brevo), paiement en ligne (Konnect/Flouci/Paymee/ClicToPay), transporteurs en mode live, pixel Meta / CAPI, studio social et IA, import CSV réel, création de produit/promo/blog de bout en bout, affichage mobile, charge, comptes client avec mot de passe (testé par Antigravity : inscription, commande, retour, annulation).

## Fait pendant ce passage

- Commandes de test archivées (15) via `admin_archive_test_order` : stock restitué, finances et tableau de bord nettoyés (13 commandes, 888 DT de ventes, résultat net 17 DT).
- Lot de démonstration du 28 nov. 23:12 (Oussama Dridi, Nour Ben Amor, Houssem Jaziri, Sonia Trabelsi, Mehdi Khelifi, etc.) conservé volontairement.
- 21 pages admin et 22 fiches produit : aucune erreur.
- Vérifiés de bout en bout : commande COD avec code promo, suivi public, cycle admin complet, encaissement COD, vente POS, ajustement de stock, formulaire de contact.

---

## Statut des corrections (29 nov. 2026)

**Corrigés (code poussé, 83 tests verts, typecheck, lint et build OK) :**

- #1 CRM : la page Clients ignore maintenant les commandes archivées (`customers.tsx`).
- #2 Autres lectures : filtre `archived_at is null` ajouté dans `ai-center.functions.ts` (commandes et lignes), `ops-api.ts` (expédition), `influencers-api.ts`, `notifications.tsx`. Volontairement non filtrés : `ai-assistant.functions.ts` (le client voit ses propres commandes) et `carrier.functions.ts` (lecture par identifiant).
- #4 Matricule fiscal : un avertissement s'affiche avant l'impression de la facture si le matricule est vide (l'impression reste possible).
- #8 Stock de test : friteuse vert sauge remise à 9 (retrait tracé via `adjust_inventory`).
- #10 Bouton « Archiver (test) » ajouté sur le détail commande (admin uniquement, confirmation).
- #12 Contact de test « TEST DEMO Contact » supprimé (il était stocké dans `crm_contacts`).
- #13 POS : le panneau « Ticket en cours » reste fixe à l'écran (`lg:sticky`).
- Vente POS de test POS-261129-6448 archivée (stock restitué).

**Restent ouverts (décision ou action de votre part) :**

- #3 Facture : net à payer 206,100 DT (timbre) contre 205,100 DT payé par le client. Décision fiscale requise (inclure le timbre dans le total de la commande ou le retirer de la facture). Non modifié pour ne pas changer une règle fiscale sans validation.
- #5 Sauvegardes : activer `.github/workflows/db-backup.yml` (ajouter les secrets `SUPABASE_DB_URL` et `BACKUP_PASSPHRASE` dans GitHub) ou passer en Pro.
- #6 Passer le dépôt GitHub en privé.
- #7 Clients de test dans le CRM : suppression irréversible, à valider.
- #9 Coordonnées de contact réelles du client (téléphone, email) à saisir dans Paramètres.
- #11 Score COD : vérifier la règle métier (chute après un retour).
- #14 Documents imprimables : vérification visuelle manuelle.

**Nouveau constat :** la facture imprime un nom de boutique (« Maison Noura ») et un téléphone (`+216`) écrits en dur dans `orders.$orderId.tsx` ; à rendre configurables avant de livrer la solution à un autre client.

---

## Mise à jour 2 (29 nov. 2026, après déploiement `731e55b`)

**Corrigés et vérifiés en production :**

- #1 CRM : vérifié, la page Clients passe de 16 à 8 commandes pour le compte test et de 16 à 15 clients.
- #14 Documents : facture, bon de livraison et étiquette s'ouvrent sans `undefined`/`NaN` (vérifié en interceptant `window.open`).
- Facture, bon de livraison et étiquette utilisent maintenant le nom et le téléphone de `store_settings` (plus de valeurs en dur). Le téléphone affiché (+216 70 000 021) est la valeur actuelle des réglages : à remplacer dans Paramètres.
- #7 Données de test : commandes « QA Admin Lifecycle » (2) et « Test QA Client » (1) archivées ; contact `[E2E-M3-CONTACT]` archivé (réversible). Il reste 14 commandes actives : 6 de démonstration (28 nov.) et 8 plus anciennes du 24 nov.
- #11 Score COD : règle volontaire et déterministe (`computeCodTrustScore` : un retour compte double dans les échecs, donc 75 devient 35 « risque élevé »). Aucun bug ; ajuster les coefficients si la règle est trop dure.

**Reste à décider ou à faire par vous :**

- #3 Timbre fiscal : facture « NET À PAYER 206,100 DT » contre « TOTAL COD 205,100 DT » sur le bon de livraison. Solution sans code : mettre le timbre à 0 dans Finances → Fiscalité (la facture et le COD concordent), ou l'inclure dans le total des commandes. Décision comptable.
- #4 Matricule fiscal : le saisir dans Finances → Fiscalité (la facture imprime encore « À renseigner… »).
- #5 Sauvegardes : secrets GitHub `SUPABASE_DB_URL` et `BACKUP_PASSPHRASE`, ou plan Pro.
- #6 Dépôt GitHub à passer en privé.
- #9 Téléphone et email du client dans Paramètres (valeurs actuelles factices).
- Commandes anciennes du 24 nov. (001001 à 001011 : « issam », « yassine », « Ghariani Mohamed Amine », « Emna Admin », « Yassine Trabelsi ») : probablement des tests, mais je ne les ai pas archivées car l'une d'elles pourrait être réelle. À confirmer. Compte `QA Inscription` : profil d'authentification de test, à supprimer dans Supabase → Authentication si inutile.
