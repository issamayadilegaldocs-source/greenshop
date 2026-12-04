# Cahier des charges Maison Noura V1.0 : réponse point par point (§22)

État au 4 décembre 2026. Numérotation du document V1.0 du 03/12/2026. Ce fichier remplace
`RECETTE-CAHIER-DES-CHARGES.md`, qui suit une ancienne numérotation.

## Lecture des statuts

| Statut | Sens |
|---|---|
| Existant | preuve dans le code ou le schéma. **Pas encore démontré en environnement de test** (§22 l'exige) |
| Fait | développé pendant ce cycle (numéro de migration indiqué) |
| À corriger | présent mais incomplet |
| À développer | absent |
| Décision propriétaire | attend un choix ou une information du client |
| Hors code | compte externe, validation juridique, essai réel ou geste d'exploitation |

## §1 à §3 : objectifs, architecture, boutique

| § | Exigence | Statut | Détail |
|---|---|---|---|
| Sécurité immédiate | changer le mot de passe partagé, comptes nominatifs | Hors code | à faire par le propriétaire |
| 1.2 | KPI avec formule, période, source, fraîcheur | À corriger | fraîcheur et limites pas partout |
| 2.2 | source de vérité, instantané des lignes, historique | Existant | |
| 3.1 | mobile, menu, fil d'Ariane | Existant | à valider sur appareils réels |
| 3.1 | arabe RTL, y compris e-mails et factures | À corriger | factures, bon de livraison, préparation et e-mail de facture faits ; à recetter |
| 3.2 | blocs d'accueil administrables | Existant | ajout, ordre, désactivation |
| 3.2 | programmation, date de fin, prévisualisation, visuel mobile | À développer | |
| 3.2 | texte alternatif des bannières | Fait | |
| 3.3 | fiche produit, variantes, zoom, avis vérifiés, compléments | Existant | |
| 3.3 | vidéo facultative | Fait | |
| 3.3 | origine/importateur, avertissements de compatibilité | À développer | |
| 3.4 | recherche tolérante, filtres, tris, état vide | Existant | |
| 3.4 | mesure des recherches sans résultat | Fait | `0113` ; liste dans Analytics, compte minimal |
| 3.5 | checkout invité, validation, anti-doublon, suivi | Existant | |
| 3.6 | Contact, FAQ, Livraison, Retours, Confidentialité, CGV | Existant | |
| 3.6 | Qui sommes-nous, Paiement, Mentions légales liés en pied de page | Fait | `0106`, `0107` |
| 3.6 | identifiants légaux (raison sociale, matricule fiscal, etc.) | Décision propriétaire | « À renseigner » dans la page Mentions légales |
| 3.6 | coordonnées, horaires, WhatsApp réels | Décision propriétaire | |

## §4 : commandes, file de travail, livraison

| § | Exigence | Statut | Détail |
|---|---|---|---|
| 4.1 | cycle de vie, motifs, historique, remboursement | Existant | |
| 4.2 | compteurs cohérents, filtres, actions | Existant | |
| 4.2 | alerte visuelle au-delà du SLA | Fait | seuil réglable dans Système (24 h par défaut) |
| 4.2 | classement par priorité et risque, autres types de tâches dans la file | À développer | |
| 4.3 | transporteurs, tarifs, montants COD séparés, rapprochement | Existant | |
| 4.3 | colis perdus ou endommagés | Fait | `0110` ; stock et argent restent décidés par l'équipe |
| 4.3 | import des fichiers de suivi, doublons, statuts inconnus | Fait | `0111` : la commande suit le colis ; CSV « suivi ; statut », formats réels à valider |
| 4.3 | relances et litiges transporteur | Fait | `0110` |
| 4.4 | score de risque explicable, tentatives de confirmation | Existant | |

## §5 : produits, stock, inventaire

| § | Exigence | Statut | Détail |
|---|---|---|---|
| 5.1 | stock par variante et lot, mouvements | Existant | |
| 5.1 | quarantaine | Fait | `0118` ; onglet Stock, hors vente et hors valorisation |
| 5.2 | lots Import/Local, devises, coût rendu, réception partielle | Existant | |
| 5.3 | feuille de comptage indépendante du théorique | Fait | `0101` ; masquage à l'écran |
| 5.3 | inventaire tournant | Fait | `0117` ; les variantes comptées depuis le plus longtemps |
| 5.3 | alertes, couverture, historique | Existant | |
| 5.4 | import avec prévisualisation, simulation, export | Existant | |
| 5.4 | annulation d'un import, images inaccessibles, catégories inconnues | À développer | |

## §6 et §7 : CRM, achats

| § | Exigence | Statut | Détail |
|---|---|---|---|
| 6.1 | fiche client unique et historique | Existant | |
| 6.1 | fusion contrôlée des doublons | Fait | `0114` ; réversible, aucune donnée réécrite |
| 6.2 | règles de segments modifiables, commandes livrées seulement | Fait | `0114` ; réglages dans Système |
| 6.2 | calcul nocturne mémorisé avec règle déclenchante | Fait | `0114` ; tâche quotidienne |
| 6.3 | notes, listes avec consentement, codes promo | Existant | |
| 6.3 | expiration des points de fidélité | Fait | `0114` ; 12 mois, désactivée par défaut |
| 7 | fournisseurs, bons de commande, factures, coût par lot | Existant | |
| 7 | évaluation fournisseur multicritère | À développer | |

## §8 : finance et caisse

| § | Exigence | Statut | Détail |
|---|---|---|---|
| 8.1, 8.2 | séparation des montants, marge estimée et réalisée, export | Existant | |
| 8.3 | ouverture, fond, entrées/sorties, fermeture à l'aveugle | Fait | `0103` ; masquage à l'écran |
| 8.3 | vente, retour et remboursement comptoir | Fait | `0103`, `0104` |
| 8.3 | écart soumis à validation | Fait | écart nul validé automatiquement |
| 8.3 | espèces, COD et carte séparés | Fait | `0105` ; Finances détaille caisse magasin et COD ; historique carte inchangé |

## §9 à §11 : marketing, pilotage, IA

| § | Exigence | Statut | Détail |
|---|---|---|---|
| 9 | codes promo, promotions, panier abandonné, UTM, SEO, images | Existant | |
| 9 | campagnes segmentées e-mail/SMS/WhatsApp avec suivi | À développer | l'envoi réel demande des comptes fournisseurs |
| 9 | performance des bannières et blocs | À développer | |
| 9 | Meta Pixel / Conversions API | Hors code | identifiants à fournir |
| 10.1 | vues par période, comparaison et exports | Fait | aujourd’hui, 7 j, mois, période libre ; comparaison avec la période précédente |
| 10.1 | filtres marque/catégorie/produit/statut, drill-down, fraîcheur | Fait | écran Analytics ; le détail ouvre la liste des commandes |
| 10.2 | alertes stock, retards, COD, marge, rotation | Existant | |
| 10.2 | hausse anormale des refus et retours | Fait | `0117` ; contrôle Audit & Santé, 7 jours contre les 28 précédents |
| 11 | assistant, fiches, recommandations, anomalies, coûts, arrêt | Existant | |
| 11 | mention « suggestion IA », intervalle d'incertitude des prévisions | À développer | |

## §12 à §14 : administration, technique, charge

| § | Exigence | Statut | Détail |
|---|---|---|---|
| 12.1 | travail du jour, filtres mémorisés | Existant | |
| 12.1 | recherche globale clients et fournisseurs | Fait | Ctrl+K ; selon les droits de lecture |
| 12.2 | rôles | Existant | |
| 12.2 | exporter et rembourser réservés aux administrateurs | Fait | remboursement bloqué en base (`0115`) ; export bloqué dans l’interface, les droits de lecture restent ceux de la base |
| 13.1 | RLS, secrets, contraintes, migrations versionnées | Existant | lecture publique des pages, articles et marques réparée (`0107`) |
| 13.1, 18.1 | sauvegardes et restauration testée | Hors code | offre gratuite sans sauvegarde |
| 13.1, 13.2 | environnements de test séparés | Hors code | prévu au démarrage des essais |
| 13.3 | MFA administrateurs | Décision propriétaire | désactivé temporairement |
| 13.3 | révocation des sessions, limite sur la recherche | Fait | `0108` |
| 13.3 | antivirus des fichiers envoyés | À développer | demande un service externe |
| 13.4 | pagination, images, cache | Existant | Core Web Vitals à mesurer |
| 14 | tests de charge et rapport p50/p95/p99 | Hors code | après création de l'environnement de test |

## §15 à §17 : audit, données, notifications

| § | Exigence | Statut | Détail |
|---|---|---|---|
| 15 | centre d'audit, gravités, historique, export | Existant | |
| 16 | export et suppression des données client | Existant | |
| 16 | conservation des clients : 3 ans, anonymisation sur validation | Fait | `0116` ; durée à faire valider juridiquement |
| 16 | autres durées de purge, registre des prestataires | Décision propriétaire | durées à fixer |
| 16 | validation juridique | Hors code | |
| 17 | modèles FR/AR avec variables, journal, anti-doublon | Fait | `0102` ; modèles inactifs jusqu'à relecture |
| 17 | notifications « préparation » et « retour » | Fait | `0117` ; envoi réel selon les comptes configurés |
| 17 | relances fréquentes des envois en échec | À développer | passage quotidien seulement |

## §18 à §22 : recette, livrables

| § | Exigence | Statut | Détail |
|---|---|---|---|
| 18 | parcours de bout en bout démontrés | Hors code | après environnement de test |
| 20 | architecture, dictionnaire, API, rôles, guides, déploiement | Existant | |
| 20 | rapport de charge, coûts récurrents, transfert des accès | Hors code | |
| 21 | nettoyage des données de test avant lancement | Hors code | |
| 22 | charge, dépendances, coût, date par exigence | Décision propriétaire | chiffrage commercial |

## Migrations de ce cycle

`0101` à `0134` sont appliquées en production avec `supabase db query -f` ; elles ne figurent pas dans
l'historique distant des migrations (voir `STAGING-ET-DEPLOIEMENT.md`).
