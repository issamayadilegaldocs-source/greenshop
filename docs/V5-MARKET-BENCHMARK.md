# GreenShop V5 — Étude Concurrentielle Indépendante (Market Benchmark — §27)

_Date d'établissement du cadre : 9 décembre 2026 · Marché cible : Tunisie (e-commerce mono-vendeur, COD prioritaire, bilingue FR/AR)._

> **Règle méthodologique V5 §27.2 :** Ce document distingue strictement les fonctions **observables publiquement**, les fonctions **à vérifier sur le terrain** (captures datées) et les capacités **inconnues** (back-office privé jamais inventé).

## 1. Panel de comparaison retenu (§27.1)

| Acteur                              | Catégorie                              | Rôle dans le benchmark                                                                                                             |
| ----------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Mytek (mytek.tn)**                | Spécialiste / Multi-catégories Tunisie | Référence locale : stock par magasin, retrait magasin, paiement en plusieurs fois, devis, fiche technique en onglets, comparateur. |
| **Jumia (jumia.com.tn / régional)** | Marketplace / COD Afrique du Nord      | Référence logistique COD, frais par zone, parcours mobile-first, promesses de livraison.                                           |
| **Amazon**                          | Référence internationale               | Référence recherche tolérante aux fautes, filtres structurés, avis vérifiés, clarté fiche produit.                                 |
| **Zalando**                         | Référence internationale Mode          | Référence expérience tailles/variantes, retours clairs, découverte visuelle.                                                       |

## 2. Grille pondérée et carte des écarts GreenShop V5 (§27.3)

| Dimension                        | Poids | Position GreenShop V5 (actuelle)                                                                               | Écart / Action recommandée                                                                             |
| -------------------------------- | ----- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **Expérience & conversion**      | 20 %  | Checkout invité, mobile-first, FR/AR RTL, validation téléphone TN, retrait magasin & express                   | Vérifier parcours mobile réel Android/iOS (T-001) + activer CDN images WebP/AVIF.                      |
| **Recherche & découverte**       | 15 %  | Synonymes FR/AR tunisiens, filtres dynamiques, comparateur, recherche visuelle IA                              | Valider tolérance aux fautes sur catalogue réel (> 200 SKU) et mesurer p95 sous charge.                |
| **Catalogue & information**      | 10 %  | PIM 9 types d'attributs (dont `range`, `dimension`, `structured`), garde de publication, variantes SKU/Barcode | Compléter les fiches produits réelles avec guides des tailles et attributs obligatoires par catégorie. |
| **Commande & livraison**         | 15 %  | 3 State Machines découplées, Picking/Packing par scan, import relevés COD CSV/XLSX, Aramex + mode manuel       | Brancher API/formats réels des transporteurs retenus (DEC-03 : First Delivery, Navex, Aramex).         |
| **SAV & confiance**              | 10 %  | Portail `/sav`, retours RMA avec quarantaine, avis vérifiés, garantie affichée                                 | Saisir coordonnées réelles + matricule fiscal + valider politique légale retours (DEC-08).             |
| **Prix & promotions**            | 10 %  | Prix calculés serveur, plancher de marge + approbation, coupons scopés, bundles, cadeaux                       | Confirmer plancher de marge et règles de cumul (DEC-09).                                               |
| **Opérations observables**       | 10 %  | Suivi public protégé, disponibilité par point de vente, promesse d'expédition 24h                              | Exécuter pilote réel entrepôt (20–50 commandes) avant achat de terminaux de scan dédiés.               |
| **Personnalisation / marketing** | 10 %  | Consentements séparés, Meta Pixel/CAPI, flux catalogues, campagnes, recommandations                            | Activer uniquement après stabilisation du stock et du SAV (règle V5 §35).                              |

## 3. Décisions d'adoption / rejet (§27.4)

- **Adopté :** Disponibilité magasin, Click & Collect, fiche technique en onglets + comparateur, devis B2B, COD structuré avec rapprochement par relevé, Picking/Packing scanné.
- **Différé (P1/P2) :** Paiement bancaire en plusieurs fois automatisé (en attente contrat banque), batch picking multi-zones, prévisions IA de demande (nécessite historique réel).
- **Rejeté (hors périmètre mono-vendeur) :** Onboarding vendeurs tiers marketplace, commissions multi-vendeurs, comptes à rebours ou rareté fictive (interdit par V5 §5.1).

_Note : Les captures URL datées des concurrents en production sont à joindre lors de la revue trimestrielle marketing._
