/**
 * Commercial occasions the admin can start from in one click (addendum §3).
 * Dates move every year (Ramadan, Aïd), so presets only give a name, a type and a default length.
 * ponytail: static list; the admin still picks the start date. Upgrade path: admin-managed table.
 */
export type OccasionKey =
  | "ramadan"
  | "aid_fitr"
  | "aid_adha"
  | "back_to_school"
  | "black_friday"
  | "sales"
  | "mothers_day"
  | "national_holiday"
  | "custom";

export type Occasion = {
  key: OccasionKey;
  name_fr: string;
  name_ar: string;
  campaign_type: "promo" | "seasonal" | "flash_sale" | "launch";
  days: number;
};

export const OCCASIONS: Occasion[] = [
  { key: "ramadan", name_fr: "Ramadan", name_ar: "رمضان", campaign_type: "seasonal", days: 30 },
  {
    key: "aid_fitr",
    name_fr: "Aïd El-Fitr",
    name_ar: "عيد الفطر",
    campaign_type: "seasonal",
    days: 4,
  },
  {
    key: "aid_adha",
    name_fr: "Aïd El-Adha",
    name_ar: "عيد الأضحى",
    campaign_type: "seasonal",
    days: 4,
  },
  {
    key: "back_to_school",
    name_fr: "Rentrée scolaire",
    name_ar: "العودة إلى المدارس",
    campaign_type: "seasonal",
    days: 21,
  },
  {
    key: "black_friday",
    name_fr: "Black Friday",
    name_ar: "الجمعة السوداء",
    campaign_type: "flash_sale",
    days: 3,
  },
  { key: "sales", name_fr: "Soldes", name_ar: "تخفيضات", campaign_type: "promo", days: 30 },
  {
    key: "mothers_day",
    name_fr: "Fête des mères",
    name_ar: "عيد الأم",
    campaign_type: "seasonal",
    days: 7,
  },
  {
    key: "national_holiday",
    name_fr: "Fête nationale",
    name_ar: "عيد وطني",
    campaign_type: "promo",
    days: 1,
  },
  {
    key: "custom",
    name_fr: "Campagne personnalisée",
    name_ar: "حملة مخصصة",
    campaign_type: "promo",
    days: 7,
  },
];

/** End date (YYYY-MM-DD) for an occasion that starts on `startDate` (YYYY-MM-DD), inclusive. */
export function occasionEnd(startDate: string, days: number): string {
  const d = new Date(`${startDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Math.max(0, days - 1));
  return d.toISOString().slice(0, 10);
}
