# Environnements, déploiement et retour arrière

| Environnement | Application | Base |
|---|---|---|
| Développement | `npm run dev` | projet Supabase de staging |
| Staging | Vercel « Preview » | second projet Supabase |
| Production | Vercel « Production » (branche `main`) | projet de production |

Le staging **n'existe pas encore** : les étapes 1 à 3 demandent le compte du propriétaire.

## Note : à faire au début des vrais tests

Décision : le second projet Supabase sera créé quand les vrais tests commenceront, pas avant.

Pourquoi : le seul projet actuel (`livrini`) est la production. Un test complet y créerait de
fausses commandes, bougerait le stock réel, fausserait la caisse et les statistiques et pourrait
écrire à de vrais numéros ; certaines écritures ne s'effacent pas proprement.

Alternative : si aucun vrai client ne commande encore et que les données sont jetables, tester sur
`livrini` puis nettoyer avant l'ouverture.

Ensuite : suivre les étapes ci-dessous, puis `CAHIER-DE-TESTS.md`.

## Créer le staging

1. Supabase : créer un second projet, sans copier de données clients réelles.
2. Appliquer le schéma : coller `supabase/bootstrap.sql` dans son éditeur SQL. En ligne de commande,
   viser le staging sans changer le projet relié : `npx supabase db query --remote=<ref-staging> -f <fichier>`.
3. Vercel > Settings > Environment Variables, portée **Preview** : URL et clés du projet de
   staging. Ne jamais mettre de clé de production en Preview. Paiement et transporteurs en sandbox.
4. Créer le premier administrateur via `/admin-setup`.

## Mettre en production

1. `npm run typecheck && npm test && npm run build`.
2. Nouvelle migration (ne jamais modifier une migration appliquée) : l'appliquer en staging,
   tester, sauvegarder la production, puis l'appliquer en production.
3. Appliquer la migration **avant** de pousser le code qui l'utilise.
4. Pousser `main`, vérifier le déploiement Vercel, l'accueil, une fiche produit et le panier.
5. Après une migration : `npm run db:types`.

Le projet travaille directement sur `main` : tant qu'aucun flux Preview n'est en place, le test
en staging se fait avant le commit.

## Retour arrière

- **Code** : Vercel > Deployments > déploiement précédent > « Promote to Production », puis
  `git revert` du commit fautif.
- **Base** : pas de retour arrière automatique. Corriger par une nouvelle migration. En cas de
  perte de données, restaurer la sauvegarde (`MISE-EN-SERVICE-ET-EXPLOITATION.md`, section 6).

## Appliquer une migration en production

`npm run db:push` échoue sur ce projet : l'historique distant utilise des versions horodatées. Ne pas lancer
`supabase migration repair`. Appliquer chaque nouveau fichier avec
`npx supabase db query --linked -f supabase/migrations/<fichier>.sql`, vérifier, puis `npm run db:types`.
Depuis `0101`, les migrations appliquées ainsi ne figurent pas dans l'historique distant.
