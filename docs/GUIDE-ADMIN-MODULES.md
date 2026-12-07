# Guide administrateur : gérer la boutique sans développeur

Ce guide couvre les opérations courantes. Chaque module se trouve dans le menu admin, à l'adresse indiquée.
Les droits sont vérifiés côté base : un rôle ne voit que ses modules.

## 1. Tableau de bord et pilotage

- **Tableau de bord** (`/admin/dashboard`) : commandes, chiffre d'affaires, clients, alertes du jour.
- **Système** (`/admin/system`) : santé technique, quotas Supabase (base et fichiers), état des intégrations (présence des réglages, aucune valeur affichée).
- **Audit total** (`/admin/audit-total`) : contrôle global. Chaque anomalie porte une gravité, un emplacement et une recommandation. Lancer un audit manuel avec le bouton prévu ; les audits programmés tournent chaque jour.
- **Notifications** (`/admin/notifications`) : messages envoyés aux clients, échecs à relancer.

## 2. Page d'accueil et contenu visuel

- **Accueil** (`/admin/homepage`) : blocs, ordre (glisser-déposer ou flèches), visibilité, brouillon, aperçu FR/AR, publication, historique des 20 dernières versions avec restauration. La carousel reste en premier.
- **Modifier l'accueil** : bouton flottant visible uniquement en connexion administrateur, sur la page d'accueil. Il ouvre le même éditeur.
- **Liens de l'en-tête et du pied** : Réglages → section liens. Adresse en `/chemin` ou `https://…` uniquement.
- **Catégories du menu** : Catégories → afficher ou masquer dans le menu.
- **Médiathèque** : Réglages → médiathèque. Renseigner le texte ALT FR/AR, les étiquettes et les droits. Un média encore utilisé ne peut pas être supprimé ; cette suppression n'est pas proposée dans l'interface.
- **Pop-ups et annonces** : Marketing → Pop-ups. Titre, texte, bouton facultatif, dates, appareils. « Une fois par session » évite de répéter le message.

## 3. Campagnes et événements

- **Calendrier** (Marketing → Calendrier) : repère les conflits entre campagnes et les campagnes à venir.
- **Campagnes** (Marketing) : statut `active` ou `paused`. Une campagne dont la date de fin est passée passe automatiquement en `ended` (tâche quotidienne).
- **Pages campagne** (Marketing → Pages campagne) : slug, titres, textes, produits (références séparées par des virgules), image et couleur d'accent. La page publique est `/campagne/<slug>` ; elle n'est visible que si la campagne est active et dans sa période.
- **Merchandising** (Marketing → Merchandising) : règles datées pour épingler ou exclure des produits sur l'accueil.
- **Simulation de remise** (Promotions → Simulation) : calcule l'effet d'une remise avant de la créer.

## 4. Produits et stock

- **Produits** (`/admin/products`) : chaque produit a au moins une variante ; un produit sans options en reçoit une par défaut.
- **Stock** (`/admin/inventory`) : mouvements et niveaux. Les produits indisponibles sortent des sélections en premier ; les stocks faibles déclenchent une alerte.
- **Réapprovisionnement** : une fois le stock rentré, les produits revenus disponibles sont signalés (retour en stock).
- **Achats et fournisseurs** (`/admin/purchases`, `/admin/suppliers`) : les coûts d'achat restent réservés aux rôles finances.
- **Import / Export et coût de revient** (fiche produit, section du même nom) : choisir le régime de l'article (achat local, import, export), le code SH, le pays d'origine ou de destination, les taux de droit de douane et de droit de consommation, et la TVA du produit (vide = taux de la boutique). Le simulateur calcule le coût de revient unitaire (import : valeur CIF + droits + frais, TVA import récupérable ou non ; export : TVA 0 % et prix dans la devise de vente) et un prix conseillé selon la marge visée. Ces données servent d'estimation : elles ne changent ni les prix ni la TVA des commandes et factures. Table `product_trade_profiles`, écriture par `save_product_trade_profile` (rôles admin et gestion produits).
- **Imports** (`/admin/imports`) : dans un arrivage, l'encart « Douane estimée d'après les fiches produits » calcule les droits ligne par ligne (CIF = valeur d'achat + fret et assurance déjà saisis, répartis par valeur) et pré-remplit le frais « Droits de douane » ; on corrige ensuite avec la quittance réelle avant d'appliquer le landed cost.

## 5. Commandes, livraison et retours

- **Commandes** (`/admin/orders`) : suivi, confirmation, préparation, expédition.
- **Livraison** (`/admin/delivery`) : bordereaux transporteurs. Export CSV transporteur accessible au rôle livraison et à l'administrateur.
- **Paiement à la livraison** : rapprochement des encaissements dans Livraison.
- **Retours** (`/admin/returns`) : réception par le service client ; le remboursement reste réservé à l'administrateur.
- **Mode maintenance** : Réglages. Pendant la maintenance les commandes sont refusées avec un message explicite.

## 6. Clients et service client

- **Clients** (`/admin/customers`) : fiche client, historique des commandes, segments, vues enregistrées.
- **Service client** (`/admin/support`) : tickets, délais de réponse, satisfaction (Qualité), modèles de réponse et base de connaissance.

## 7. Automatisations

- **Automatisations** (`/admin/automations`) : un workflow = déclencheur, conditions, actions, délai. Activer ou désactiver chaque workflow ; tester avant de l'activer ; l'historique des exécutions est consultable.

## 8. Finances et IA

- **Finances** (`/admin/finances`) : export comptable réservé au rôle finances et à l'administrateur.
- **Configuration IA** (Réglages) : clé OpenAI, clé Claude, fournisseur texte, budget mensuel. Une alerte e-mail est envoyée une fois par mois à 80 % du budget.

## 9. Droits et journal

- **Utilisateurs et rôles** (Réglages) : attribuer un rôle. Un rôle ne voit que les modules de ses permissions.
- **Journal d'audit** : chaque action administrative et chaque export sensible y figure.

## 10. Opérations quotidiennes recommandées

1. Ouvrir le tableau de bord et les alertes ouvertes.
2. Traiter les commandes en attente depuis 24 h et les COD en retard.
3. Vérifier les pop-ups et campagnes en cours ou qui se terminent.
4. Lire les anomalies critiques de l'audit total.

## Ce qui n'est pas dans l'interface

- Sauvegardes et restauration : gérées chez Supabase. Vérifier la procédure de restauration hors application.
- Surveillance externe du site (disponibilité, bande passante) : à consulter chez Vercel et Supabase.
- Environnement de test séparé : à créer avant les tests de charge.
