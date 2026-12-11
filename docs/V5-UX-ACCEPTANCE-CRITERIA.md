# GreenShop V5 — UX Acceptance Criteria écran par écran (§5)

_Date : 9 décembre 2026 · Langues : Français (LTR) et Arabe (RTL) · Devise : TND (3 décimales)._

## 1. Matrice des 7 états UX obligatoires (§5.3)

Chaque écran storefront et back-office doit gérer explicitement :

| État UX               | Comportement exigé                                                                | Implémentation de référence                                          |
| --------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| **Loading**           | Skeleton / spinner stable sans CLS ; boutons d'action désactivés pendant mutation | `Skeleton`, `isPending` sur boutons                                  |
| **Empty**             | Message clair FR/AR + action utile (réinitialiser filtres, créer un élément)      | `EmptyState` (`AdminShell.tsx`), états vides boutique                |
| **Success**           | Confirmation explicite (`toast.success`) + prochaine étape claire                 | `sonner` toasts + redirections / mise à jour cache                   |
| **Error**             | Message non technique utilisateur + bouton réessayer + trace serveur (`error_id`) | `ErrorState`, `dbErrorMessage()`, `report-browser-error.ts`          |
| **Validation**        | Erreur champ par champ en conservant les valeurs saisies valides                  | Validation Zod / formulaires contrôlés                               |
| **Forbidden**         | Refus côté serveur (RLS/RPC) + message neutre sans révéler de données protégées   | `canAccessAdminPath`, policies RLS                                   |
| **Offline / Timeout** | Conservation de l'état local sûr ; pas de double soumission financière            | Clés d'idempotence (`create_order`, `transition_order_domain_state`) |

## 2. Critères d'acceptation par écran (§5.2)

| Écran                    | Route                                      | Critères d'acceptation obligatoires                                                                                                                                                  | Preuve / Test                                                                      |
| ------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| **Accueil**              | `/`                                        | Sections configurables, liens valides, FR/AR RTL, images optimisées, sections vides masquées, aperçu avant publication (`?preview=`)                                                 | `home-config.test.ts`, `db-homepage-versions`, `e2e/v5-storefront-and-ops.spec.ts` |
| **Catégorie / Boutique** | `/shop`, `/categories`                     | Titre/description localisés, tri stable, filtres par attributs `is_filterable`, pagination, état sans résultat, URL partageable                                                      | `db-search-terms`, `db-search-misses`, `e2e`                                       |
| **Recherche**            | `/shop?q=`                                 | Tolérance fautes FR/AR + synonymes tunisiens, suggestions, état vide avec alternatives                                                                                               | `tunisian-search.ts`, `db-search-terms`                                            |
| **Fiche produit**        | `/product/$slug`                           | Galerie, prix TND, disponibilité réelle, attributs/onglets, variantes obligatoires avant ajout panier, livraison/retour                                                              | `commerce/reference-features.test.ts`, `db-product-views`                          |
| **Panier & Checkout**    | `/cart`                                    | Achat invité, validation téléphone tunisien, calcul serveur (sous-total, remises, frais, total), revalidation stock, anti-double commande (`idempotency_key`), consentements séparés | `db-e2e`, `db-revue-lots-6-10-suite`                                               |
| **Compte client**        | `/my-account`, `/my-orders`, `/my-returns` | Isolation stricte au propriétaire (RLS), historique commandes/retours, réinitialisation sécurisée                                                                                    | `db-e2e`, `db-public-read`                                                         |
| **Suivi commande**       | `/track-order`                             | Statut client compréhensible ; aucune fuite de données internes (`unit_cost`) ou d'autres clients                                                                                    | `e2e/v5-storefront-and-ops.spec.ts`                                                |
| **Picking & Packing**    | `/admin/picking`                           | File de préparation, scan SKU/barcode (rejet immédiat mauvais SKU / sur-quantité), blocage packing si incomplet, exceptions manquant/endommagé, impression étiquette, handover       | `db-v5-picking-packing.test.ts`                                                    |
| **Livraison & COD**      | `/admin/delivery`                          | Import CSV/XLSX relevés transporteurs avec aperçu, anti-doublon fichier/ligne, partiels, litiges, rapprochement                                                                      | `cod-statement.test.ts`, `db-v5-cod-statement.test.ts`                             |
| **Détail commande**      | `/admin/orders/$orderId`                   | Affichage et pilotage découplé des 3 State Machines (`Order`, `Shipment`, `Collection`), journal immuable, réouverture contrôlée                                                     | `db-v5-state-machines.test.ts`                                                     |

## 3. Objectifs Core Web Vitals & Accessibilité (§5.4)

- **LCP** ≤ 2,5 s · **INP** ≤ 200 ms · **CLS** ≤ 0,1 au p75 (à mesurer en production via Lighthouse / CrUX).
- **Accessibilité** : navigation clavier, focus visible, contrastes conformes, `dir="rtl"` / `lang="ar"` vérifiés automatiquement en E2E.
