/** Prices are stored in TND with 3 decimals (millimes). */
export function formatTND(
  value: number | string | null | undefined,
  locale: "fr" | "ar" = "fr",
): string {
  const n = typeof value === "string" ? Number(value) : (value ?? 0);
  const formatted = new Intl.NumberFormat(locale === "ar" ? "ar-TN" : "fr-TN", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(Number.isFinite(n) ? n : 0);
  return locale === "ar" ? `${formatted} د.ت` : `${formatted} DT`;
}

export function formatDate(
  value: string | Date | null | undefined,
  locale: "fr" | "ar" = "fr",
  withTime = false,
) {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-TN" : "fr-FR", {
    dateStyle: "medium",
    ...(withTime ? { timeStyle: "short" } : {}),
  }).format(d);
}

/** URL-safe slug: lowercase ascii, hyphen-separated. */
export function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** Attribute code: lowercase ascii, underscore-separated. */
export function codify(input: string): string {
  return slugify(input).replace(/-/g, "_").slice(0, 40);
}

/** Map database error codes raised by our functions to readable French messages. */
export function dbErrorMessage(error: unknown): string {
  const raw =
    error && typeof error === "object" && "message" in error
      ? String((error as { message: string }).message)
      : String(error);
  const map: Record<string, string> = {
    category_cycle: "Une catégorie ne peut pas être sa propre sous-catégorie.",
    category_too_deep: "Arborescence trop profonde.",
    forbidden: "Action réservée aux administrateurs.",
    not_authenticated: "Veuillez vous connecter.",
    uq_variant_combination: "Deux variantes ont la même combinaison d'options.",
    duplicate_combination: "Deux variantes ont la même combinaison d'options.",
    variants_required: "Ajoutez au moins une variante.",
    active_variant_required: "Au moins une variante doit rester active.",
    variant_options_required: "Chaque variante doit avoir ses options (taille, couleur…).",
    category_required: "Choisissez une catégorie.",
    invalid_attribute: "Une caractéristique ne correspond pas à la catégorie choisie.",
    invalid_option: "Une valeur choisie n'existe plus. Rechargez la page.",
    too_many_images: "20 photos maximum par produit.",
    too_many_variants: "200 variantes maximum par produit.",
    invalid_quantity: "Quantité invalide.",
    insufficient_stock: "Stock insuffisant pour cette opération.",
    insufficient_stock_at_pickup:
      "Stock insuffisant dans ce point de retrait. Choisissez un autre magasin ou la livraison.",
    invalid_bundle: "Ce pack n'est plus valide ou sa composition a changé.",
    mfa_admin_enrollment_required:
      "Enrôlez d'abord la MFA sur au moins un compte administrateur avant d'activer cette obligation.",
    mfa_aal2_required:
      "Vérification MFA (code à 6 chiffres) requise pour cette opération sensible.",
    dual_validation_requires_second_approver:
      "Une autre personne que l'auteur de la dépense doit la valider.",
    expense_not_pending: "Cette dépense a déjà été validée ou refusée.",
    approval_variant_missing:
      "Cette demande ne précise pas la variante concernée : refaites la demande depuis la fiche produit.",
    already_reviewed: "Cette demande a déjà été traitée.",
    approval_not_found: "Demande introuvable.",
    expense_not_found: "Dépense introuvable.",
    admin_only: "Action réservée aux administrateurs.",
    sod_same_actor_forbidden:
      "Séparation des tâches : vous ne pouvez pas valider votre propre demande.",
    reason_required: "Indiquez un motif (5 caractères minimum).",
    table_not_deletable: "Cet enregistrement ne peut pas être supprimé.",
    record_not_found: "Enregistrement introuvable.",
    supplier_has_financial_history:
      "Ce fournisseur a des commandes, paiements, factures ou lots : il ne peut pas être supprimé.",
    purchase_order_has_history:
      "Ce bon de commande a des paiements, factures ou réceptions : annulez-le au lieu de le supprimer.",
    invoice_paid_cannot_delete:
      "Une facture payée (même partiellement) ne peut pas être supprimée.",
    import_shipment_locked: "Dossier d'import clôturé ou réceptionné : suppression impossible.",
    shipment_reconciled_cannot_delete: "Expédition déjà rapprochée (COD) : suppression impossible.",
    gift_card_used_cannot_delete: "Carte cadeau déjà utilisée : suppression impossible.",
    invalid_origin_type: "Origine invalide (IMPORT ou LOCAL).",
    invalid_unit_cost: "Coût unitaire invalide.",
    batch_origin_already_set: "L'origine de ce lot est déjà définie.",
    split_not_allowed_status: "Fractionnement possible uniquement avant expédition.",
    split_not_allowed_payment:
      "Commande payée ou avec carte cadeau / fidélité : fractionnement impossible.",
    split_not_allowed_marketplace: "Commande avec articles vendeurs : fractionnement impossible.",
    split_not_allowed_shipment:
      "Une expédition transporteur existe déjà : le montant à encaisser ne peut plus changer.",
    split_would_empty_order: "Gardez au moins un article sur la commande d'origine.",
    wrong_purchase_circuit:
      "Circuit non autorisé : votre rôle couvre uniquement l'import ou uniquement les achats locaux.",
    po_approval_required:
      "Ce bon de commande dépasse le plafond : il doit être validé par une 2e personne avant envoi, réception ou paiement.",
    approval_fields_locked:
      "La validation se fait uniquement avec le bouton « Valider (2e niveau) ».",
    sod_self_approval:
      "Vous êtes à l'origine de cette opération : une autre personne doit la valider.",
    already_approved: "Ce bon de commande est déjà validé.",
    po_not_found: "Bon de commande introuvable.",
    sod_creator_cannot_pay:
      "Séparation des tâches : la personne qui a créé ce bon de commande ne peut pas le payer.",
    sod_creator_cannot_receive:
      "Séparation des tâches : la personne qui a créé ce bon de commande ne peut pas le réceptionner.",
    sod_counter_cannot_validate:
      "Séparation des tâches : la personne qui a ouvert l'inventaire ne peut pas le valider.",
    batch_not_found: "Lot introuvable.",
    approval_required: "Cette correction de stock doit être approuvée par un responsable.",
    request_not_pending: "Cette demande a déjà été traitée.",
    customer_has_open_orders: "Ce client a encore des commandes en cours.",
    uncounted_lines: "Saisissez toutes les quantités comptées avant de valider.",
    reason_required_for_variance: "Indiquez un motif pour chaque écart.",
    no_open_cash_session: "Ouvrez d'abord la caisse.",
    cash_session_already_open: "Une caisse est déjà ouverte.",
    cash_reason_required: "Indiquez un motif.",
    self_validation_forbidden: "Une autre personne doit valider cet écart.",
    cannot_revoke_self: "Utilisez « Se déconnecter » pour votre propre compte.",
    shipment_not_found: "Colis introuvable.",
    dispute_not_found: "Litige introuvable.",
    merge_loop: "Cette fusion créerait une boucle.",
    already_merged: "Cette fiche est déjà fusionnée.",
    refund_admin_only: "Seul un administrateur peut rembourser.",
    not_inactive: "Ce client n'a pas dépassé le délai de conservation.",
    variant_not_found: "Aucune variante avec ce SKU.",
    period_locked: "Cette période comptable est clôturée.",
    period_not_finished: "Choisissez une date passée.",
    reopen_admin_only: "Seul un administrateur peut rouvrir une période.",
    maintenance_mode: "La boutique est en maintenance : réessayez un peu plus tard.",
    staff_account: "Un compte du personnel ne peut pas être anonymisé.",
    too_many_requests: "Trop de demandes. Réessayez dans une heure.",
    feature_disabled: "Ce service n'est pas disponible pour le moment.",
    price_below_floor:
      "Prix sous le minimum autorisé (coût + marge minimale) : un administrateur doit valider ce prix.",
    quote_expired: "Ce devis a expiré.",
    quote_not_found: "Devis introuvable.",
    invalid_action: "Opération inconnue.",
    product_variants_sku_key: "Une référence de variante est déjà utilisée par un autre produit.",
    products_sku_key: "Cette référence produit est déjà utilisée.",
    products_slug_key: "Cette adresse web est déjà utilisée par un autre produit.",
    duplicate_sku: "Cette référence produit est déjà utilisée.",
    duplicate_slug: "Cette adresse web est déjà utilisée par un autre produit.",
    product_not_found: "Produit introuvable.",
    product_in_orders: "Produit déjà commandé : il a été archivé.",
    invalid_payload: "Certaines données sont invalides. Vérifiez le formulaire.",
    order_not_found: "Commande introuvable.",
    same_status: "La commande est déjà dans ce statut.",
    invalid_transition: "Transition de statut non autorisée.",
    cannot_cancel: "Cette commande ne peut plus être annulée.",
    order_not_delivered: "La commande n'est pas encore livrée.",
    already_collected: "Le paiement a déjà été encaissé.",
    invalid_amount: "Montant invalide.",
    collector_required: "Indiquez le nom de l'encaisseur.",
    return_not_found: "Retour introuvable.",
    return_window_expired: "Le délai de retour est dépassé.",
    return_not_ready: "Ce retour n'est pas prêt à être traité.",
    already_processed: "Cet article a déjà été traité.",
    quantity_exceeds_order: "Quantité supérieure à la commande.",
    invalid_reason: "Motif invalide.",
    invalid_items: "Articles invalides.",
    invalid_promo: "Code promo invalide.",
    promo_min_not_met: "Montant minimum du code promo non atteint.",
    promo_not_applicable: "Ce code promo ne couvre aucun article.",
    promo_customer_limit: "Limite d'utilisation de ce code atteinte pour ce client.",
    invalid_promo_price: "Le prix promo doit être inférieur au prix actuel.",
    invalid_period: "Période invalide.",
    preorder_unavailable: "La précommande n'est pas disponible pour cet article.",
    preorder_full: "Il ne reste pas assez d'unités en arrivage.",
    preorder_exists: "Une précommande est déjà enregistrée avec ce numéro.",
    preorder_delay_required: "Indiquez le délai annoncé.",
    schedule_overlap: "Une promotion est déjà prévue sur cette période.",
    invalid_name: "Nom invalide.",
    invalid_phone: "Numéro de téléphone invalide.",
    invalid_city: "Ville invalide.",
    invalid_address: "Adresse invalide.",
    invalid_email: "E-mail invalide.",
    variant_unavailable: "Variante indisponible.",
  };
  const missing = /missing_required:\s*([^\n"]+)/.exec(raw);
  if (missing) return `Caractéristiques obligatoires manquantes : ${missing[1]!.trim()}.`;
  for (const [code, msg] of Object.entries(map)) if (raw.includes(code)) return msg;
  if (raw.includes("duplicate key") && raw.includes("slug")) return "Ce slug est déjà utilisé.";
  if (raw.includes("duplicate key") && raw.includes("code"))
    return "Ce code d'attribut existe déjà dans cette catégorie.";
  if (raw.includes("duplicate key")) return "Cette valeur existe déjà.";
  if (raw.includes("violates foreign key") && raw.includes("categories"))
    return "Impossible : cette catégorie contient des sous-catégories ou des produits.";
  if (raw.includes("check constraint")) return "Valeur invalide.";
  return raw;
}

/** Compact "waiting since" label: 40 min, 3 h, 2 j. */
export function formatAge(iso: string, locale: "fr" | "ar" = "fr") {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 60) return locale === "ar" ? `${min} د` : `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return locale === "ar" ? `${h} س` : `${h} h`;
  const d = Math.floor(h / 24);
  return locale === "ar" ? `${d} يوم` : `${d} j`;
}
