# Relecture du cahier des charges — état au 3 décembre 2026

Méthode : lecture du document section par section, puis recherche dans le code et le schéma.
**« Couvert » signifie qu'une preuve existe dans le code, pas que l'écran a été testé.** Les écrans
d'administration n'ont pas été parcourus. « Non vérifié » : preuve insuffisante pour conclure.

## Manques constatés (à développer)

| §        | Exigence     | État    | Constat                                                                                                   |
| -------- | ------------ | ------- | --------------------------------------------------------------------------------------------------------- |
| 10, 15.1 | Trafic total | Partiel | conversion mesurée sur les seuls visiteurs consentants (`0098`) ; le trafic complet demande l'accès à GA4 |

## Couvert dans le code

| §       | Domaine                                                                                                                                            |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.2, 2  | TND, boutique mono-vendeur (accès vendeur fermé par `0085`), journal des actions, rôles, validation à deux niveaux                                 |
| 3.4–3.6 | variantes, zoom, avis modérés, panier, délégation, doublons de commande, COD, suivi `/track-order`, compte, retours, favoris                       |
| 4       | cycle de vie, fractionnement, tentatives de contact, impressions, rapprochement COD et ancienneté                                                  |
| 5       | deux circuits, lots avec origine et coût, devises, frais et clé de répartition, pièces jointes, méthode de valorisation réglable                   |
| 6, 7    | mouvements historisés, inventaires, corrections approuvées, échéances, paiements, prévision de trésorerie, unicité des factures                    |
| 9       | fiche client, segments avec règles, modèles de réponses FR/AR, consentements                                                                       |
| 13      | nouvelle commande, stock bas, import en retard, échéance fournisseur, COD non réglé                                                                |
| 14      | descriptions, analyses, suggestions de réapprovisionnement, assistant, approbations                                                                |
| 16      | score et méthode, statuts, lancement manuel et quotidien, comparaison, export PDF/CSV, responsable, contrôles manuels                              |
| 17      | RBAC, MFA disponible, séparation des tâches disponible, journal des connexions et des prix, limitation de débit, export et suppression des données |
| 19      | sitemap, données structurées, redirections 301                                                                                                     |
| 23, 25  | tests automatisés base et application, guides, API, architecture, déploiement, reprise                                                             |

## Traité après la relecture (`0086` appliquée en production)

| §        | Élément                                                                                                                                                                                                                               |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4.3      | commandes livrées verrouillées (déjà en place, `0063`) ; toute modification de montant journalisée                                                                                                                                    |
| 10       | aucun pixel ni outil de mesure sans accord du visiteur ; choix modifiable sur la page confidentialité                                                                                                                                 |
| 13       | délai d'alerte « commande non confirmée » réglable (l'audit garde son seuil de 48 h)                                                                                                                                                  |
| 16.1     | l'audit enregistre la version déployée                                                                                                                                                                                                |
| 16.6     | filtres par gravité et responsable ; la période se choisit par exécution                                                                                                                                                              |
| 17       | journal des réglages fiscaux, transporteurs et paiement (noms des champs seulement)                                                                                                                                                   |
| 22       | modèle d'import téléchargeable                                                                                                                                                                                                        |
| 25       | `DEPENDANCES-ET-LICENCES.md` ; coûts et échéances à remplir                                                                                                                                                                           |
| 8        | preuve de livraison : document joint à la commande                                                                                                                                                                                    |
| 11       | filtres produits et clients mémorisés                                                                                                                                                                                                 |
| 12       | auteur et date de la dernière modification des paramètres de la boutique                                                                                                                                                              |
| 14       | arrêt de l'IA et plafond mensuel de coût (déjà en place)                                                                                                                                                                              |
| 15.1     | taux de confirmation et délai moyen jusqu'à expédition                                                                                                                                                                                |
| 22       | export complet des commandes, clients et stock, daté                                                                                                                                                                                  |
| 25       | `DICTIONNAIRE-DES-DONNEES.md` généré depuis le schéma                                                                                                                                                                                 |
| 5.2      | demandes de prix et devis fournisseur, séparés des bons de commande (`0090`)                                                                                                                                                          |
| 5.6      | marge réalisée lot par lot dans Finances                                                                                                                                                                                              |
| 7        | paiements non rapprochés ou en double signalés par l'audit (déjà en place)                                                                                                                                                            |
| 9        | rappels datés, sur la commande et la file (`0090`) ; page de désinscription (`0090`)                                                                                                                                                  |
| 11.1     | période au choix, nombre de commandes, panier moyen, achats, réceptions attendues, échéances et réclamations, marges estimée et réalisée avec leur complétude                                                                         |
| 15.3     | filtres Analytics par transporteur et fournisseur ; export avec date et filtres                                                                                                                                                       |
| 22       | contrôle avant import : lignes rejetées listées, aucune valeur inventée                                                                                                                                                               |
| 15.4     | analyses exportables en CSV et XLSX avec date et filtres, PDF par impression                                                                                                                                                          |
| 3.3      | produits épuisés : alerte, sans alerte ou masqués des listes (`0092`)                                                                                                                                                                 |
| 5.3      | estimation et explication de l'écart par frais d'import (`0092`)                                                                                                                                                                      |
| 5.4, 6   | retour au fournisseur depuis le stock endommagé, avoir attendu suivi ; rebut par ajustement de stock (`0092`)                                                                                                                         |
| 10       | prix promotionnels programmés (`0092`)                                                                                                                                                                                                |
| 18       | journal des erreurs serveur et navigateur sans données personnelles, 30 jours (`0092`)                                                                                                                                                |
| 10       | coupons limités à une catégorie ou à des produits, limite par client ; un seul code par commande (`0093`)                                                                                                                             |
| 10       | campagne (UTM) enregistrée sur la commande en ligne et ventes par campagne dans Analytics (`0094`)                                                                                                                                    |
| 8        | supplément de livraison au poids, désactivé tant qu'aucun prix par kg n'est saisi (`0095`) ; poids volumétrique des colis et campagnes de livraison datées (`0100`)                                                                   |
| 3.5, 6   | précommande par variante, désactivée par défaut, plafonnée à l'arrivage ; demande sans réservation de stock, convertie en commande par le personnel (`0096`). Les articles épuisés masqués des listes le restent même précommandables |
| 10       | test A/B du texte du bouton « Acheter maintenant », visiteurs consentants seulement (`0097`)                                                                                                                                          |
| 10, 15.1 | taux de conversion et coût d'acquisition par campagne (dépense saisie, nouveaux clients via `utm_campaign`) ; mesure désactivée par défaut (`0098`)                                                                                   |
| 19       | titre et description SEO saisis sur le produit utilisés par la fiche (français) ; sinon nom et description                                                                                                                            |

## Non vérifié

Design, mobile, tablette et RTL (§3.1, 19) ; accessibilité ; pagination et tris de la boutique ;
Les écrans ajoutés n'ont pas
été parcourus dans un navigateur.

## À régler hors code (propriétaire ou professionnel)

| Sujet                                                   | État constaté                                                                             |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| MFA obligatoire du personnel (§17)                      | **désactivée** (base et interface), choix du propriétaire pendant les tests ; à réactiver |
| Séparation des tâches (§17)                             | **désactivée** en production ; à réactiver après les tests                                |
| Sauvegarde et restauration (§21)                        | workflow présent ; secrets non configurés, restauration non testée                        |
| Environnement de staging (§18)                          | absent ; procédure écrite                                                                 |
| Charge et performance (§18, 23)                         | `scripts/load-test.mjs` à exécuter avec accord                                            |
| Paiement, transporteurs, email/SMS réels (§20)          | non testés avec des comptes réels                                                         |
| Fiscalité, valorisation, conservation des données (§27) | à valider                                                                                 |
| Fiches produits sans métadonnées SEO (§19)              | 441 au dernier essai d'audit                                                              |
| Captures dans les guides, formation (§25)               | à faire                                                                                   |
| Dépôt privé, 2FA du second membre                       | reportés après les tests                                                                  |

## Sécurité des dépendances

`npm audit --omit=dev` : aucune vulnérabilité après mise à jour de `cross-spawn`.
