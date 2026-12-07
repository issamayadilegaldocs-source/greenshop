# Dictionnaire des KPI — Tableau de bord direction (F-41)

*Référence : `src/lib/bi/kpi-dictionary.ts` (affiché directement dans le tableau de bord admin).*

| Indicateur | Formule | Source SQL | Fraîcheur | Provisoire vs clôturé |
|---|---|---|---|---|
| **Chiffre d'affaires engagé (brut)** | Somme des totaux commandes hors annulé / refusé / retourné (TND TTC, timbre inclus) | `orders` (`archived_at IS NULL`) | Temps réel | Provisoire jusqu'à clôture de période comptable (figé après clôture) |
| **Marge estimée** | `∑(line_total − quantity × unit_cost)` sur lignes non annulées avec coût | `order_items`, `orders` | Temps réel (complétude % affichée) | Provisoire (coût catalogue au moment de la commande) |
| **Marge réalisée (FIFO)** | `∑(line_total − coût FIFO des lots alloués)` sur commandes livrées | `order_items`, `order_batch_allocations` | Temps réel (recalculé à chaque livraison) | Clôturé dès le verrouillage de période ; correction uniquement par écriture d'ajustement |
| **COD restant dû** | COD encaissé sur commandes livrées − montants reversés et rapprochés | `orders`, `cod_remittances`, `financial_entries` | Temps réel | Provisoire tant que le bordereau transporteur n'est pas validé |
| **Valeur du stock (FIFO)** | `∑(qty_remaining × unit_cost_tnd)` sur les lots actifs | `inventory_batches` | Temps réel | Instantané ; figé lors de la clôture mensuelle |
| **Taux de retour / refus** | `(retournées + refusées) ÷ expédiées × 100` | `orders`, `return_requests` | Temps réel | Provisoire sur les 14 derniers jours (délai légal de retour ouvert) |
| **CAC & ROAS** | `CAC = dépenses ÷ nouveaux clients attribués` · `ROAS = CA attribué ÷ dépenses` | `marketing_campaigns`, `order_attribution` | Quotidien / à la saisie | Provisoire pendant la fenêtre d'attribution (30 j par défaut, configurable) |
| **Taux d'abandon panier** | `paniers abandonnés ÷ (abandonnés + commandes) × 100` | `abandoned_carts`, `orders` | Temps réel (sous consentement) | Indicateur estimatif (non comptable) |
