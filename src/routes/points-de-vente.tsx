import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Clock, MapPin, Phone, ShieldCheck, Building2 } from "lucide-react";
import { StoreLayout } from "@/components/store/StoreLayout";
import { supabase } from "@/integrations/supabase/client";
import { buildHreflangLinks } from "@/lib/growth/seo";
import { pickLocale, useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/points-de-vente")({
  head: ({ match }) => ({
    meta: [
      { title: "Nos points de vente — Maison Noura" },
      {
        name: "description",
        content:
          "Adresses, horaires d'ouverture, téléphones, SAV et service entreprise Maison Noura en Tunisie.",
      },
    ],
    links: buildHreflangLinks("/points-de-vente", match.search),
  }),
  component: StoreLocatorPage,
});

type PublicStoreRow = {
  id: string;
  name_fr: string;
  name_ar: string | null;
  city: string;
  address: string | null;
  phone: string | null;
  sav_phone: string | null;
  b2b_phone: string | null;
  opening_hours: Record<string, string> | null;
  allow_click_collect: boolean;
  latitude: number | null;
  longitude: number | null;
};

function StoreLocatorPage() {
  const { tr, locale } = useI18n();

  const storesQ = useQuery({
    queryKey: ["public", "store-locator"],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("warehouses")
        .select(
          "id, name_fr, name_ar, city, address, phone, sav_phone, b2b_phone, opening_hours, allow_click_collect, latitude, longitude",
        )
        .eq("is_active", true)
        .eq("is_public_store", true)
        .order("name_fr");
      if (error) throw error;
      return (data ?? []) as PublicStoreRow[];
    },
  });

  return (
    <StoreLayout>
      <div className="mx-auto max-w-6xl space-y-8 px-4 py-10">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            {tr("Nos points de vente", "نقاط البيع الخاصة بنا")}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {tr(
              "Retrouvez nos magasins, horaires d'ouverture, retrait en magasin (Click & Collect), SAV et service entreprise.",
              "تعرف على فروعنا، أوقات العمل، السحب من المتجر، خدمة ما بعد البيع وخدمة الشركات.",
            )}
          </p>
        </div>

        {!storesQ.data?.length ? (
          <div className="rounded-2xl border bg-card p-8 text-center text-sm text-muted-foreground">
            {tr(
              "Boutique 100 % en ligne avec livraison nationale dans les 24 gouvernorats. Nos points de vente apparaîtront ici dès leur ouverture.",
              "متجر إلكتروني مع توصيل لكامل الولايات الـ24. ستظهر نقاط البيع هنا فور افتتاحها.",
            )}
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {storesQ.data.map((st) => (
              <article key={st.id} className="space-y-4 rounded-2xl border bg-card p-6 shadow-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold">
                      {pickLocale(st as Record<string, unknown>, "name", locale)}
                    </h2>
                    <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                      <MapPin className="h-4 w-4 shrink-0" />
                      {st.address ? `${st.address}, ` : ""}
                      {st.city}
                    </p>
                  </div>
                  {st.allow_click_collect && (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                      Click & Collect
                    </span>
                  )}
                </div>

                {st.opening_hours && Object.keys(st.opening_hours).length > 0 && (
                  <div className="space-y-1 rounded-xl bg-muted/40 p-3 text-xs">
                    <p className="flex items-center gap-1.5 font-semibold">
                      <Clock className="h-3.5 w-3.5" /> {tr("Horaires d'ouverture", "أوقات العمل")}
                    </p>
                    <dl className="grid grid-cols-2 gap-1 pt-1">
                      {Object.entries(st.opening_hours).map(([day, hours]) => (
                        <div key={day} className="flex justify-between gap-2">
                          <dt className="text-muted-foreground">{day}</dt>
                          <dd className="font-medium">{hours}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}

                <div className="flex flex-wrap gap-4 text-xs">
                  {st.phone && (
                    <span className="inline-flex items-center gap-1.5" dir="ltr">
                      <Phone className="h-3.5 w-3.5 text-primary" /> {st.phone}
                    </span>
                  )}
                  {st.sav_phone && (
                    <span className="inline-flex items-center gap-1.5" dir="ltr">
                      <ShieldCheck className="h-3.5 w-3.5 text-primary" /> SAV : {st.sav_phone}
                    </span>
                  )}
                  {st.b2b_phone && (
                    <span className="inline-flex items-center gap-1.5" dir="ltr">
                      <Building2 className="h-3.5 w-3.5 text-primary" /> Pro : {st.b2b_phone}
                    </span>
                  )}
                </div>

                {st.latitude != null && st.longitude != null && (
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${st.latitude}&mlon=${st.longitude}#map=16/${st.latitude}/${st.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block text-xs font-medium text-primary underline"
                  >
                    {tr("Voir sur la carte", "عرض على الخريطة")} →
                  </a>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </StoreLayout>
  );
}
