# Procès-Verbal de Recette — Maison Noura V2

_Référence : Cahier des charges « Ultimate » V2.0 & PRD Maison Noura V2._
_Version livrée : migration `0185` · 516/516 tests automatisés verts (145 fichiers) · Typecheck & build production validés._

---

## 1. Identification

| Champ                           | Valeur                                                            |
| ------------------------------- | ----------------------------------------------------------------- |
| **Projet**                      | Maison Noura V2 (boutique FR/AR Tunisie + Back-office ERP/CRM/BI) |
| **Environnement de recette**    | Staging (URL : `___________________________`)                     |
| **Date d'ouverture de recette** | `____ / ____ / 2026`                                              |
| **Date de clôture / signature** | `____ / ____ / 2026`                                              |
| **Représentant Propriétaire**   | `___________________________`                                     |
| **Représentant Technique**      | `___________________________`                                     |

---

## 2. Résultats des scénarios obligatoires (Annexe B : T-001 à T-012)

_Procédures détaillées dans [CAHIER-DE-TESTS.md](./CAHIER-DE-TESTS.md) et [TESTS-DE-CHARGE.md](./TESTS-DE-CHARGE.md)._

| Code      | Scénario                                                                              | Exigences        | Statut (`OK` / `KO` / `Réserve`) | Date | Preuve / Observations |
| --------- | ------------------------------------------------------------------------------------- | ---------------- | -------------------------------- | ---- | --------------------- |
| **T-001** | Parcours achat mobile FR (Android, iOS, PC), anti-doublon, récapitulatif exact        | F-01, F-07       | `[ ]`                            |      |                       |
| **T-002** | Parcours complet AR / RTL, e-mail client en arabe, documents imprimés sur papier      | F-02             | `[ ]`                            |      |                       |
| **T-003** | Vue direction import, local et consolidée = import + local au millime près            | F-28             | `[ ]`                            |      |                       |
| **T-004** | Achat simultané des 5 dernières unités par 50 clients (0 survente, stock final 0)     | F-29, NF-03      | `[ ]`                            |      |                       |
| **T-005** | Webhooks répétés / hors ordre / signature invalide — idempotence sans doublon         | F-20, NF-03      | `[ ]`                            |      |                       |
| **T-006** | Rapprochement COD par commande et bordereau transporteur (écarts détectés)            | F-21             | `[ ]`                            |      |                       |
| **T-007** | RBAC / RLS par rôle (refus serveur sur actions et exports non autorisés)              | NF-07            | `[ ]`                            |      |                       |
| **T-008** | Édition CMS : publication programmée (heure de Tunis) + retour version précédente     | F-14, F-04       | `[ ]`                            |      |                       |
| **T-009** | Audit Total : détection, qualification, assignation et clôture d'anomalies            | F-47             | `[ ]`                            |      |                       |
| **T-010** | Restauration isolée prouvée et datée depuis sauvegarde nocturne (RPO ≤ 24h, RTO ≤ 4h) | NF-12            | `[ ]`                            |      |                       |
| **T-011** | Tests de charge & endurance (500 000 vues / 500 commandes/j, p95 API ≤ 500 ms)        | NF-04, NF-17..20 | `[ ]`                            |      |                       |
| **T-012** | Dégradation externe (panne transporteur/e-mail simulée, reprise sans doublon)         | F-24, F-48       | `[ ]`                            |      |                       |

---

## 3. Checklist Go / No-Go avant mise en production (Annexe A)

| #   | Critère bloquant P0                                                                              | Vérifié |
| --- | ------------------------------------------------------------------------------------------------ | ------- |
| 1   | Identité légale réelle, coordonnées et matricule fiscal saisis (`F-05`)                          | `[ ]`   |
| 2   | Environnement de staging séparé de la production (`NF-01`)                                       | `[ ]`   |
| 3   | Sauvegardes nocturnes actives + restauration `T-010` prouvée (`NF-12`)                           | `[ ]`   |
| 4   | Dépôt GitHub passé en privé (`NF-09`)                                                            | `[ ]`   |
| 5   | MFA (`aal2`) enrôlée et obligatoire sur tous les comptes admin + séparation des tâches (`NF-08`) | `[ ]`   |
| 6   | Toutes les données de test archivées/nettoyées avant la première vraie commande                  | `[x]`   |
| 7   | Offres Supabase et Vercel dimensionnées selon le rapport de charge (`NF-21`)                     | `[ ]`   |
| 8   | Paiements en ligne non testés en réel masqués (COD seul au lancement, H1)                        | `[x]`   |
| 9   | Moniteur de disponibilité externe branché sur `/api/health` (`NF-13`)                            | `[ ]`   |
| 10  | Formation par rôle effectuée avec les guides et runbooks (`NF-16`)                               | `[ ]`   |

---

## 4. Décision de recette

- `[ ]` **Acceptée sans réserve (GO mise en production)**
- `[ ]` **Acceptée avec réserves mineures** (liste ci-dessous, échéance : `____ / ____ / 2026`)
- `[ ]` **Refusée (NO-GO)** — anomalies bloquantes à corriger avant nouvelle présentation

**Réserves / remarques :**

> ---
>
> ---

**Signatures :**

| Propriétaire — Maison Noura    | Responsable Technique          |
| ------------------------------ | ------------------------------ |
| Nom : ________________________ | Nom : ________________________ |
| Date : _______________________ | Date : _______________________ |
| Signature :                    | Signature :                    |
