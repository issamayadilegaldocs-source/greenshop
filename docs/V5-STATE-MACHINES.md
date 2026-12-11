# GreenShop V5 — Spécification Formelle des State Machines (§9)

_Date : 9 décembre 2026 · Implémentation : `supabase/migrations/0180_v5_independent_state_machines.sql`, `0181`, `0182`, `src/lib/state-machines.ts`._

## 1. Principe fondamental d'indépendance

Les trois dimensions d'une commande évoluent **indépendamment** via le service central transactionnel `public.transition_order_domain_state(...)` avec clé d'idempotence (`idempotency_key`), verrouillage atomique (`FOR UPDATE`), contrôle RBAC par domaine et journal immuable (`public.order_state_events`).

| Machine                      | Colonne `orders`   | Acteurs autorisés                             | États terminaux          |
| ---------------------------- | ------------------ | --------------------------------------------- | ------------------------ |
| **Order State**              | `order_state`      | `admin`, `orders.manage`                      | `CANCELLED`, `COMPLETED` |
| **Shipment State**           | `shipment_state`   | `admin`, `delivery.manage`, `orders.manage`   | `DELIVERED`, `RETURNED`  |
| **Collection/Payment State** | `collection_state` | `admin`, `finances.manage`, `delivery.manage` | `RECONCILED`, `REFUNDED` |

## 2. Diagrammes de transitions

### 2.1 Order State (Cycle commercial & opérationnel)

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  [*] --> PENDING_CONFIRMATION
  DRAFT --> PENDING_CONFIRMATION
  DRAFT --> CANCELLED
  PENDING_CONFIRMATION --> CONFIRMED
  PENDING_CONFIRMATION --> REVIEW_REQUIRED
  PENDING_CONFIRMATION --> CANCELLED
  REVIEW_REQUIRED --> CONFIRMED
  REVIEW_REQUIRED --> PROCESSING
  REVIEW_REQUIRED --> COMPLETED
  REVIEW_REQUIRED --> CANCELLED
  CONFIRMED --> PROCESSING
  CONFIRMED --> REVIEW_REQUIRED
  CONFIRMED --> CANCELLED
  PROCESSING --> READY_TO_PACK
  PROCESSING --> PACKED
  PROCESSING --> REVIEW_REQUIRED
  PROCESSING --> CANCELLED
  READY_TO_PACK --> PACKED
  READY_TO_PACK --> REVIEW_REQUIRED
  READY_TO_PACK --> CANCELLED
  PACKED --> COMPLETED
  PACKED --> REVIEW_REQUIRED
  PACKED --> CANCELLED
```

### 2.2 Shipment State (Cycle physique colis & transporteur)

```mermaid
stateDiagram-v2
  [*] --> NOT_CREATED
  NOT_CREATED --> LABEL_CREATED
  NOT_CREATED --> READY_FOR_PICKUP
  LABEL_CREATED --> READY_FOR_PICKUP
  LABEL_CREATED --> HANDED_OVER
  LABEL_CREATED --> NOT_CREATED
  READY_FOR_PICKUP --> HANDED_OVER
  READY_FOR_PICKUP --> IN_TRANSIT
  HANDED_OVER --> IN_TRANSIT
  HANDED_OVER --> OUT_FOR_DELIVERY
  HANDED_OVER --> DELIVERED
  HANDED_OVER --> DELIVERY_FAILED
  HANDED_OVER --> RETURN_TO_SENDER
  IN_TRANSIT --> OUT_FOR_DELIVERY
  IN_TRANSIT --> DELIVERED
  IN_TRANSIT --> DELIVERY_FAILED
  IN_TRANSIT --> RETURN_TO_SENDER
  OUT_FOR_DELIVERY --> DELIVERED
  OUT_FOR_DELIVERY --> DELIVERY_FAILED
  OUT_FOR_DELIVERY --> RETURN_TO_SENDER
  DELIVERY_FAILED --> OUT_FOR_DELIVERY
  DELIVERY_FAILED --> DELIVERED
  DELIVERY_FAILED --> RETURN_TO_SENDER
  RETURN_TO_SENDER --> RETURNED
```

### 2.3 Collection / Payment State (Dette client, COD & rapprochement)

```mermaid
stateDiagram-v2
  [*] --> NOT_DUE
  NOT_DUE --> COD_DUE
  NOT_DUE --> REMITTED
  NOT_DUE --> RECONCILED
  NOT_DUE --> REFUND_PENDING
  COD_DUE --> CARRIER_REPORTED_COLLECTED
  COD_DUE --> PARTIALLY_REMITTED
  COD_DUE --> REMITTED
  COD_DUE --> RECONCILED
  COD_DUE --> DISPUTED
  COD_DUE --> NOT_DUE
  CARRIER_REPORTED_COLLECTED --> PARTIALLY_REMITTED
  CARRIER_REPORTED_COLLECTED --> REMITTED
  CARRIER_REPORTED_COLLECTED --> RECONCILED
  CARRIER_REPORTED_COLLECTED --> DISPUTED
  PARTIALLY_REMITTED --> REMITTED
  PARTIALLY_REMITTED --> RECONCILED
  PARTIALLY_REMITTED --> DISPUTED
  REMITTED --> RECONCILED
  REMITTED --> DISPUTED
  DISPUTED --> CARRIER_REPORTED_COLLECTED
  DISPUTED --> PARTIALLY_REMITTED
  DISPUTED --> REMITTED
  DISPUTED --> RECONCILED
  DISPUTED --> REFUND_PENDING
  REFUND_PENDING --> REFUNDED
  REFUND_PENDING --> DISPUTED
```

## 3. Gardes, codes d'erreur et règles de reprise

| Code d'erreur stable                   | Condition de rejet                                               | Procédure de reprise                                                   |
| -------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `forbidden`                            | Rôle sans permission sur le domaine cible                        | Demander l'action à un opérateur habilité.                             |
| `invalid_transition:<from>-><to>`      | Transition non autorisée par la matrice                          | Suivre l'étape intermédiaire requise.                                  |
| `terminal_state_immutable`             | Modification directe d'un état terminal                          | Utiliser `allow_reopen = true` (admin uniquement) + motif obligatoire. |
| `reopen_requires_admin`                | Tentative de réouverture par un non-admin                        | Escalader à un administrateur.                                         |
| `reopen_reason_required`               | Réouverture sans motif documenté                                 | Saisir un motif explicite non vide.                                    |
| `parcel_already_dispatched_use_return` | Annulation commande alors que le colis est remis au transporteur | Ouvrir une interception/retour (`RETURN_TO_SENDER` / RMA).             |
| `picking_incomplete_packing_blocked`   | Validation packing avec articles non scannés                     | Terminer le scan ou approuver une exception admin.                     |

## 4. Tests automatisés de preuve

- `src/lib/state-machines.test.ts` (matrice & gardes TS)
- `src/test/db-v5-state-machines.test.ts` (transitions découplées, idempotence, réouverture contrôlée, garde post-remise)
- `src/test/db-v5-picking-packing.test.ts` (liaison Picking/Packing → `READY_TO_PACK` / `PACKED` / `HANDED_OVER` / `COD_DUE`)
- `src/test/db-v5-cod-statement.test.ts` (liaison relevé COD → `PARTIALLY_REMITTED` / `RECONCILED` / `DISPUTED`)
