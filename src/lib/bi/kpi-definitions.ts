/**
 * KPI definition sheets (cahier des charges §15.4): definition and formula, source, update
 * frequency, owner and data quality. Owners are default roles, to be confirmed by the owner.
 */
export type KpiQuality = "confirmed" | "estimate" | "missing";

export type KpiDefinition = {
  key: string;
  labelFr: string;
  labelAr: string;
  formulaFr: string;
  sourceFr: string;
  frequencyFr: string;
  ownerFr: string;
  quality: KpiQuality;
};

const LIVE = "À chaque ouverture de l'écran";

const sheet = (
  key: string,
  labelFr: string,
  labelAr: string,
  formulaFr: string,
  sourceFr: string,
  ownerFr: string,
  quality: KpiQuality = "confirmed",
  frequencyFr = LIVE,
): KpiDefinition => ({
  key,
  labelFr,
  labelAr,
  formulaFr,
  sourceFr,
  frequencyFr,
  ownerFr,
  quality,
});

export const KPI_DEFINITIONS: KpiDefinition[] = [
  sheet(
    "taux_confirmation",
    "Taux de confirmation",
    "نسبة التأكيد",
    "Commandes confirmées (à un moment ou à un statut postérieur) ÷ commandes de la période.",
    "Commandes et historique des statuts",
    "Responsable commandes",
  ),
  sheet(
    "delai_traitement",
    "Délai moyen jusqu'à expédition",
    "متوسط المدة حتى الشحن",
    "Moyenne des heures entre la création et la première expédition, commandes expédiées seulement.",
    "Commandes et historique des statuts",
    "Responsable entrepôt",
  ),
  sheet(
    "ca_valide",
    "CA total valide",
    "إجمالي المبيعات الصالحة",
    "Somme des totaux des commandes non archivées, hors annulées, refusées, en cours de retour et retournées.",
    "Commandes de la période",
    "Direction",
  ),
  sheet(
    "ca_livre",
    "CA livré",
    "مبيعات مسلمة",
    "Somme des totaux des commandes au statut « livrée ».",
    "Commandes",
    "Finance",
  ),
  sheet(
    "panier_moyen",
    "Panier moyen",
    "متوسط السلة",
    "CA total valide ÷ nombre de commandes valides.",
    "Commandes",
    "Direction",
  ),
  sheet(
    "marge_brute",
    "Marge brute estimée",
    "الهامش الإجمالي التقديري",
    "Montant des lignes valides − quantité × coût unitaire figé sur la ligne.",
    "Lignes de commande",
    "Finance",
    "estimate",
  ),
  sheet(
    "taux_ops",
    "Taux de livraison, d'annulation et de retour",
    "نسب التوصيل والإلغاء والإرجاع",
    "Commandes du statut ÷ total des commandes non archivées × 100.",
    "Commandes",
    "Responsable commandes",
  ),
  sheet(
    "taux_refus",
    "Taux de refus",
    "نسبة الرفض",
    "Commandes refusées à la livraison (y compris en cours de retour) ÷ total des commandes non archivées × 100.",
    "Commandes",
    "Responsable commandes",
  ),
  sheet(
    "stock_val",
    "Valorisation du stock",
    "قيمة المخزون بالتكلفة",
    "Quantité disponible × coût de la variante, sinon coût rendu du produit, sinon 50 % du prix.",
    "Variantes actives, stock et coûts",
    "Finance",
    "estimate",
  ),
  sheet(
    "roas",
    "ROAS marketing",
    "عائد الإنفاق الإعلاني",
    "Revenu saisi sur les campagnes ÷ dépenses saisies, toutes périodes.",
    "Campagnes marketing (saisie manuelle)",
    "Responsable marketing",
    "estimate",
  ),
  sheet(
    "tresorerie",
    "Prévision de trésorerie",
    "توقعات السيولة",
    "Dettes fournisseurs restantes par échéance et COD à encaisser ; confirmé et estimation séparés des paiements réels.",
    "Bons de commande, factures, paiements, commandes, encaissements",
    "Finance",
    "estimate",
  ),
  sheet(
    "abandon",
    "Abandon de panier",
    "التخلي عن السلة",
    "Paniers enregistrés inactifs depuis 24 h sans commande ultérieure du même client / paniers identifiables. Les visiteurs anonymes ne sont pas comptés.",
    "Paniers enregistrés, commandes",
    "Responsable marketing",
    "estimate",
  ),
  sheet(
    "conversion",
    "Taux de conversion",
    "نسبة التحويل",
    "Non calculé : aucune mesure de fréquentation n'est reliée à l'application.",
    "Source manquante",
    "Responsable marketing",
    "missing",
    "—",
  ),
];
