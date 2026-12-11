# Plan & Résultats des Tests de Charge (NF-04, NF-17 à NF-20)

> **Règle absolue** : ne jamais exécuter ces scripts contre la production (`greenshop-drab.vercel.app` ou `msjlwxjsmijwnyywhknf`). Les deux scripts refusent automatiquement toute URL de production.

## 1. Cible du cahier des charges

- **Trafic nominal** : 500 000 pages vues / jour (~6 req/s en moyenne, ~20 req/s en journée).
- **Commandes** : 500 commandes / jour, avec **pic ×5 sur 1 heure** (~105 commandes/h, ~30–100 visiteurs simultanés).
- **Parcours testés** : accueil (`/`), catalogue & filtres (`/shop`, `/shop?q=...`, `/shop?sort=price_asc`), fiche produit (`/product/<slug>`), panier (`/cart`), suivi de commande (`/track`), création de commande concurrente (`scripts/stock-race-test.mjs`).

## 2. Commandes à lancer sur l'environnement de staging

```bash
# Scénario nominal (20 VU, 120 s)
node scripts/load-test.mjs https://<staging-url>.vercel.app --scenario=nominal --concurrency=20 --seconds=120

# Scénario pic ×5 (100 VU, 300 s)
node scripts/load-test.mjs https://<staging-url>.vercel.app --scenario=pic --concurrency=100 --seconds=300

# Scénario recherche FR/AR (30 VU, 120 s)
node scripts/load-test.mjs https://<staging-url>.vercel.app --scenario=search --concurrency=30 --seconds=120

# Scénario endurance (20 VU, 1800 s)
node scripts/load-test.mjs https://<staging-url>.vercel.app --scenario=endurance --concurrency=20 --seconds=1800

# Concurrence stock : 50 commandes simultanées sur 10 unités (attendu : exactement 10 succès, 40 insufficient_stock)
SUPABASE_URL="https://<staging-ref>.supabase.co" \
SUPABASE_PUBLISHABLE_KEY="<staging-anon-key>" \
TEST_VARIANT_ID="<uuid-variante-stock-10>" \
TEST_PHONE="90000001" \
TEST_EMAIL="test@staging.local" \
EXPECTED_STOCK=10 \
node scripts/stock-race-test.mjs 50
```

## 3. Seuils de réussite

- **p95 nominal** : ≤ 1 500 ms · **taux d'erreur** : ≤ 0,5 %.
- **p95 pic ×5** : ≤ 2 500 ms · **taux d'erreur** : ≤ 1,0 %.
- **p95 recherche** : ≤ 500 ms.
- **Endurance** : dérive p95 2e moitié vs 1re moitié ≤ 20 %.
- **Concurrence stock** : **0 survente** (exactement 10 commandes acceptées sur 50 pour 10 unités), **0 doublon**.

## 4. Tableau de résultats (à remplir par le propriétaire après exécution sur staging)

| Date         | Scénario          | URL Staging | Requêtes | p50 (ms) | p95 (ms) | Erreurs (%) | Cache HIT (%) | Verdict (OK/KO) |
| :----------- | :---------------- | :---------- | :------- | :------- | :------- | :---------- | :------------ | :-------------- |
| _YYYY-MM-DD_ | Nominal (20 VU)   |             |          |          |          |             |               | [ ]             |
| _YYYY-MM-DD_ | Pic ×5 (100 VU)   |             |          |          |          |             |               | [ ]             |
| _YYYY-MM-DD_ | Recherche FR/AR   |             |          |          |          |             |               | [ ]             |
| _YYYY-MM-DD_ | Endurance         |             |          |          |          |             |               | [ ]             |
| _YYYY-MM-DD_ | Concurrence 50/10 |             | 50       | —        | —        | —           | —             | [ ]             |
