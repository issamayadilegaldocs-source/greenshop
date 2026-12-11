# Guide du back-office par rôle — Maison Noura

Établi à partir du code. Les écrans d'administration n'ont pas été parcourus à l'écran pour ce
guide : **à vérifier à l'écran** et à illustrer de captures lors de la formation.

Accès : `/auth` puis `/admin`. Les administrateurs et profils à privilèges activent la double
authentification (Paramètres > Sécurité & MFA). Une page non autorisée affiche « Accès restreint ».

## Guide de l'acheteur

Commander (paiement à la livraison) ; suivre dans « Mes commandes » ; demander un retour ; dans
« Mon compte », télécharger ses données ou demander leur suppression.

## Procédures quotidiennes par rôle

### Responsable commandes

1. **Ma file** : appeler les nouvelles commandes ; marquer « Injoignable » si besoin.
2. **Commandes** : confirmer, suivre la préparation, fractionner une expédition partielle.
3. Fiche commande : « Documents » (impression), « Créer / Expédier via API » ou saisie du « N° de suivi ».
4. Commandes WhatsApp, téléphone ou message privé : les saisir comme nouvelle commande avec leur
   canal, pour que le stock soit réservé.

### Préparateur

Ouvrir les commandes confirmées, préparer, passer à « en préparation » puis « prête à expédier ».
Aucune autre action n'est autorisée.

### Responsable entrepôt

1. **Stock > Stock par variante** : « Ajuster » avec un motif. Sans droit d'approbation, la
   correction part en demande « à approuver » ; le stock ne change qu'après approbation.
2. **Stock > Inventaire physique** : compter, motiver chaque écart, faire « Valider les écarts »
   par un profil autorisé.
3. **Stock > Lots & Origine** : contrôler les lots sans origine ou sans coût.
4. **Retours** : « Traiter » chaque retour reçu (remis en stock ou endommagé).

### Direction

Accueil et **Analytics** (bouton « Définitions KPI ») ; approuver les corrections de stock ;
valider les bons de commande au deuxième niveau ; lancer et suivre **Audit Total**
(« Lancer l'audit maintenant », « Checklists manuelles », « Corriger »).

### Comptable

**Finances** : Compte de Résultat, Import / Local & Consolidation (dont la prévision de
trésorerie), Charges d'exploitation, Grand Livre & COD, Fiscalité Tunisie ; « Export CSV
comptable ». Le traitement comptable et fiscal se valide avec un professionnel.

### Service client

**Service client** : répondre (« Enregistrer la réponse »), ajouter une « Note interne »,
enregistrer un « Message reçu du client », « Rouvrir ». Les demandes de suppression de données
apparaissent en haut de page, visibles par les administrateurs uniquement ; à traiter sous 30 jours.

### Administrateur

**Paramètres** : Boutique & Livraison, IA & Clés API, Rôles & Permissions, Sécurité & MFA, Page
d'accueil CMS, Journal d'audit (connexions du personnel, changements de prix, actions sensibles).

## Gestion import, achats locaux, réception, coûts

1. **Fournisseurs** : créer le fournisseur avec son circuit (import ou local).
2. **Achats** : « Nouveau bon de commande » (devise, taux vers TND, arrivée prévue, échéance de
   paiement), puis validation au deuxième niveau.
3. **Imports** : créer l'expédition, saisir les frais et le taux de change.
4. Réception : sur le bon de commande, « Réceptionner en stock ». Le lot reçoit son coût rendu.
   Ne pas utiliser « Ajuster » pour une réception fournisseur.
5. **Fournisseurs > Factures fournisseurs / Paiements** : saisir la facture et son échéance,
   puis chaque paiement **rattaché au bon de commande** : la prévision de trésorerie calcule le
   reste dû à partir de ces paiements.

## Rapprochement COD

1. Fiche commande livrée : « Encaisser COD ».
2. **Livraison & COD > Réconciliation COD** : rapprocher les reversements du transporteur et
   traiter les écarts.
3. **Ancienneté & Perf.** : relancer les montants anciens.
4. Contrôle hebdomadaire : Finances > Grand Livre & COD.

## Contrôle de fin de journée

Notifications et résumé d'audit ; commandes non confirmées ; stock faible ; demandes de
correction en attente ; tickets ouverts.
