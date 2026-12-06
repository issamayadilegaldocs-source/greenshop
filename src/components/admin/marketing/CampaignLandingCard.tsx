import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { purgeStorefrontCache } from "@/lib/cache/cache.functions";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

const EMPTY = {
  slug: "",
  title_fr: "",
  title_ar: "",
  text_fr: "",
  text_ar: "",
  skus: "",
  image_url: "",
  accent: "",
};

/** Public landing page of a campaign: text FR/AR and the products it shows. */
export function CampaignLandingCard() {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const [campaignId, setCampaignId] = useState("");
  const [form, setForm] = useState(EMPTY);
  const list = useQuery({
    queryKey: ["admin", "campaign-landings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("marketing_campaigns")
        .select(
          "id, name, status, landing_slug, landing_title_fr, landing_title_ar, landing_text_fr, landing_text_ar, landing_product_ids, landing_image_url, landing_accent",
        )
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data;
    },
  });
  const save = useMutation({
    mutationFn: async () => {
      const skus = form.skus
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      let ids: string[] = [];
      if (skus.length) {
        const { data, error } = await supabase.from("products").select("id, sku").in("sku", skus);
        if (error) throw error;
        ids = (data ?? []).map((p) => p.id);
      }
      const { error } = await supabase
        .from("marketing_campaigns")
        .update({
          landing_slug: form.slug.trim() || null,
          landing_title_fr: form.title_fr.trim() || null,
          landing_title_ar: form.title_ar.trim() || null,
          landing_text_fr: form.text_fr.trim() || null,
          landing_text_ar: form.text_ar.trim() || null,
          landing_product_ids: ids,
          landing_image_url: form.image_url.trim() || null,
          landing_accent: form.accent.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", campaignId);
      if (error) throw error;
      await purgeStorefrontCache({ data: { tags: ["catalog"] } }).catch(() => undefined);
    },
    onSuccess: () => {
      toast.success(tr("Page enregistrée", "تم حفظ الصفحة"));
      qc.invalidateQueries({ queryKey: ["admin", "campaign-landings"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  const pick = (id: string) => {
    setCampaignId(id);
    const c = list.data?.find((x) => x.id === id);
    setForm({
      slug: c?.landing_slug ?? "",
      title_fr: c?.landing_title_fr ?? "",
      title_ar: c?.landing_title_ar ?? "",
      text_fr: c?.landing_text_fr ?? "",
      text_ar: c?.landing_text_ar ?? "",
      skus: "",
      image_url: c?.landing_image_url ?? "",
      accent: c?.landing_accent ?? "",
    });
  };
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 text-sm">
      <h2 className="font-semibold">{tr("Pages de campagne", "صفحات الحملات")}</h2>
      <select
        className="h-9 w-full rounded-md border bg-background px-2"
        value={campaignId}
        onChange={(e) => pick(e.target.value)}
        aria-label={tr("Campagne", "الحملة")}
      >
        <option value="">{tr("Choisir une campagne", "اختر حملة")}</option>
        {list.data?.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name} {c.landing_slug ? `· /campagne/${c.landing_slug}` : ""}
          </option>
        ))}
      </select>
      {campaignId && (
        <form
          className="grid gap-2 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <Input
            required
            pattern="[a-z0-9-]{3,60}"
            value={form.slug}
            placeholder="slug-campagne"
            aria-label="Slug"
            onChange={(e) => setForm({ ...form, slug: e.target.value })}
          />
          <Input
            value={form.skus}
            placeholder={tr(
              "Références produits, séparées par des virgules (vide = inchangé)",
              "مراجع المنتجات بفواصل",
            )}
            aria-label={tr("Références", "المراجع")}
            onChange={(e) => setForm({ ...form, skus: e.target.value })}
          />
          <Input
            value={form.title_fr}
            placeholder="Titre (FR)"
            aria-label="Titre (FR)"
            maxLength={120}
            onChange={(e) => setForm({ ...form, title_fr: e.target.value })}
          />
          <Input
            dir="rtl"
            value={form.title_ar}
            placeholder="Titre (AR)"
            aria-label="Titre (AR)"
            maxLength={120}
            onChange={(e) => setForm({ ...form, title_ar: e.target.value })}
          />
          <Textarea
            value={form.text_fr}
            placeholder="Texte (FR)"
            aria-label="Texte (FR)"
            maxLength={1000}
            onChange={(e) => setForm({ ...form, text_fr: e.target.value })}
          />
          <Textarea
            dir="rtl"
            value={form.text_ar}
            placeholder="Texte (AR)"
            aria-label="Texte (AR)"
            maxLength={1000}
            onChange={(e) => setForm({ ...form, text_ar: e.target.value })}
          />
          <Input
            value={form.image_url}
            placeholder={tr("Image (https://… ou /chemin)", "صورة (https://… أو /مسار)")}
            aria-label={tr("Image", "الصورة")}
            onChange={(e) => setForm({ ...form, image_url: e.target.value })}
          />
          <Input
            value={form.accent}
            placeholder="#RRGGBB"
            pattern="#[0-9a-fA-F]{6}"
            aria-label={tr("Couleur d'accent", "لون التمييز")}
            onChange={(e) => setForm({ ...form, accent: e.target.value })}
          />
          <div className="flex flex-wrap items-center gap-2 md:col-span-2">
            <Button type="submit" disabled={save.isPending}>
              {tr("Enregistrer la page", "حفظ الصفحة")}
            </Button>
            {form.slug.trim() && (
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  try {
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    const { data, error } = await (supabase as any).rpc(
                      "create_cms_preview_token",
                      {
                        _target_path: `/campagne/${form.slug.trim()}`,
                        _draft_payload: {
                          title_fr: form.title_fr.trim() || undefined,
                          title_ar: form.title_ar.trim() || undefined,
                          text_fr: form.text_fr.trim() || undefined,
                          text_ar: form.text_ar.trim() || undefined,
                          image_url: form.image_url.trim() || undefined,
                          accent: form.accent.trim() || undefined,
                        },
                        _entity_type: "campaign",
                        _entity_id: campaignId,
                      },
                    );
                    if (error) throw error;
                    const tok = (data as { token?: string })?.token;
                    if (tok) {
                      window.open(
                        `/campagne/${form.slug.trim()}?preview=${encodeURIComponent(tok)}`,
                        "_blank",
                        "noopener",
                      );
                    }
                  } catch (e) {
                    toast.error(dbErrorMessage(e));
                  }
                }}
              >
                {tr("Prévisualiser", "معاينة")}
              </Button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
