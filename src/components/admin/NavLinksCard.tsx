import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { purgeStorefrontCache } from "@/lib/cache/cache.functions";
import { dbErrorMessage } from "@/lib/format";
import { DEFAULT_FOOTER_CONFIG, parseFooterConfig, type FooterConfig } from "@/lib/home-config";
import { useI18n } from "@/lib/i18n";

const EMPTY = { location: "footer", label_fr: "", label_ar: "", href: "/", display_order: 0 };

export function NavLinksCard() {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [footerCfg, setFooterCfg] = useState<FooterConfig>(DEFAULT_FOOTER_CONFIG);
  const footerQ = useQuery({
    queryKey: ["admin", "footer-config"],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("store_settings")
        .select("footer_config")
        .maybeSingle();
      if (error) throw error;
      return parseFooterConfig(data?.footer_config);
    },
  });
  useEffect(() => {
    if (footerQ.data) setFooterCfg(footerQ.data);
  }, [footerQ.data]);
  const saveFooter = useMutation({
    mutationFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase as any)
        .from("store_settings")
        .update({ footer_config: footerCfg })
        .eq("id", true);
      if (error) throw error;
    },
    onSuccess: async () => {
      await purgeStorefrontCache({ data: { tags: ["settings"] } }).catch(() => undefined);
      qc.invalidateQueries({ queryKey: ["admin", "footer-config"] });
      qc.invalidateQueries({ queryKey: ["store-settings"] });
      toast.success(tr("Pied de page enregistré", "تم حفظ إعدادات أسفل الصفحة"));
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  const q = useQuery({
    queryKey: ["admin", "nav-links"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("nav_links")
        .select("*")
        .order("location")
        .order("display_order");
      if (error) throw error;
      return data;
    },
  });
  const done = async () => {
    await purgeStorefrontCache({ data: { tags: ["settings"] } }).catch(() => undefined);
    qc.invalidateQueries({ queryKey: ["admin", "nav-links"] });
    qc.invalidateQueries({ queryKey: ["public", "nav-links"] });
  };
  const run = useMutation({
    mutationFn: async (op: { add: true } | { id: string; active?: boolean }) => {
      const table = supabase.from("nav_links");
      const { error } =
        "add" in op
          ? await table.insert({ ...form, href: form.href.trim() })
          : op.active === undefined
            ? await table.delete().eq("id", op.id)
            : await table.update({ is_active: op.active }).eq("id", op.id);
      if (error) throw error;
    },
    onSuccess: (_, op) => {
      if ("add" in op) setForm(EMPTY);
      done();
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  const text = (key: "label_fr" | "label_ar" | "href", label: string) => (
    <Input
      required
      className="max-w-52"
      dir={key === "label_ar" ? "rtl" : "ltr"}
      maxLength={key === "href" ? 300 : 60}
      value={form[key]}
      onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      placeholder={label}
      aria-label={label}
    />
  );
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5 text-sm">
      <h2 className="text-base font-semibold">
        {tr("Liens de l'en-tête et du pied de page", "روابط أعلى وأسفل الصفحة")}
      </h2>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run.mutate({ add: true });
        }}
      >
        <select
          className="h-9 rounded-md border bg-background px-2"
          value={form.location}
          aria-label={tr("Emplacement", "المكان")}
          onChange={(e) => setForm({ ...form, location: e.target.value })}
        >
          <option value="header">{tr("En-tête", "أعلى الصفحة")}</option>
          <option value="footer">{tr("Pied de page", "أسفل الصفحة")}</option>
        </select>
        {text("label_fr", tr("Libellé (FR)", "العنوان (فرنسية)"))}
        {text("label_ar", tr("Libellé (AR)", "العنوان (عربية)"))}
        {text("href", tr("Adresse (/page ou https://…)", "الرابط"))}
        <Input
          type="number"
          className="max-w-20"
          value={form.display_order}
          onChange={(e) => setForm({ ...form, display_order: Number(e.target.value) })}
          aria-label={tr("Ordre", "الترتيب")}
        />
        <Button type="submit" disabled={run.isPending}>
          {tr("Ajouter", "إضافة")}
        </Button>
      </form>
      {q.error ? (
        <p className="text-destructive">{dbErrorMessage(q.error)}</p>
      ) : (
        <ul className="divide-y">
          {q.data?.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="min-w-0 flex-1 truncate">
                {l.location === "header" ? tr("En-tête", "أعلى") : tr("Pied", "أسفل")} ·{" "}
                {l.label_fr} · <span dir="ltr">{l.href}</span>
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={run.isPending}
                onClick={() => run.mutate({ id: l.id, active: !l.is_active })}
              >
                {l.is_active ? tr("Masquer", "إخفاء") : tr("Afficher", "إظهار")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={run.isPending}
                onClick={() => run.mutate({ id: l.id })}
              >
                {tr("Supprimer", "حذف")}
              </Button>
            </li>
          ))}
        </ul>
      )}

      {/* F-13: Configurable footer column titles & contact block */}
      <div className="mt-5 space-y-3 border-t pt-4">
        <h3 className="text-sm font-semibold">
          {tr(
            "Colonnes et bloc contact du pied de page",
            "عناوين الأعمدة وبيانات التواصل أسفل الصفحة",
          )}
        </h3>
        <div className="grid gap-2 sm:grid-cols-2">
          <Input
            value={footerCfg.col1_title_fr}
            onChange={(e) => setFooterCfg({ ...footerCfg, col1_title_fr: e.target.value })}
            placeholder={tr("Colonne 1 (FR)", "العمود 1 (فرنسية)")}
            aria-label={tr("Colonne 1 (FR)", "العمود 1 (فرنسية)")}
          />
          <Input
            dir="rtl"
            value={footerCfg.col1_title_ar}
            onChange={(e) => setFooterCfg({ ...footerCfg, col1_title_ar: e.target.value })}
            placeholder={tr("Colonne 1 (AR)", "العمود 1 (عربية)")}
            aria-label={tr("Colonne 1 (AR)", "العمود 1 (عربية)")}
          />
          <Input
            value={footerCfg.col2_title_fr}
            onChange={(e) => setFooterCfg({ ...footerCfg, col2_title_fr: e.target.value })}
            placeholder={tr("Colonne 2 (FR)", "العمود 2 (فرنسية)")}
            aria-label={tr("Colonne 2 (FR)", "العمود 2 (فرنسية)")}
          />
          <Input
            dir="rtl"
            value={footerCfg.col2_title_ar}
            onChange={(e) => setFooterCfg({ ...footerCfg, col2_title_ar: e.target.value })}
            placeholder={tr("Colonne 2 (AR)", "العمود 2 (عربية)")}
            aria-label={tr("Colonne 2 (AR)", "العمود 2 (عربية)")}
          />
          <Input
            value={footerCfg.col3_title_fr}
            onChange={(e) => setFooterCfg({ ...footerCfg, col3_title_fr: e.target.value })}
            placeholder={tr("Colonne Contact (FR)", "عمود التواصل (فرنسية)")}
            aria-label={tr("Colonne Contact (FR)", "عمود التواصل (فرنسية)")}
          />
          <Input
            dir="rtl"
            value={footerCfg.col3_title_ar}
            onChange={(e) => setFooterCfg({ ...footerCfg, col3_title_ar: e.target.value })}
            placeholder={tr("Colonne Contact (AR)", "عمود التواصل (عربية)")}
            aria-label={tr("Colonne Contact (AR)", "عمود التواصل (عربية)")}
          />
          <Input
            value={footerCfg.address_fr}
            onChange={(e) => setFooterCfg({ ...footerCfg, address_fr: e.target.value })}
            placeholder={tr("Adresse affichée (FR)", "العنوان المعروض (فرنسية)")}
            aria-label={tr("Adresse affichée (FR)", "العنوان المعروض (فرنسية)")}
          />
          <Input
            dir="rtl"
            value={footerCfg.address_ar}
            onChange={(e) => setFooterCfg({ ...footerCfg, address_ar: e.target.value })}
            placeholder={tr("Adresse affichée (AR)", "العنوان المعروض (عربية)")}
            aria-label={tr("Adresse affichée (AR)", "العنوان المعروض (عربية)")}
          />
          <Input
            value={footerCfg.hours_fr}
            onChange={(e) => setFooterCfg({ ...footerCfg, hours_fr: e.target.value })}
            placeholder={tr("Horaires (FR, ex. Lun-Sam 9h-18h)", "أوقات العمل (فرنسية)")}
            aria-label={tr("Horaires (FR)", "أوقات العمل (فرنسية)")}
          />
          <Input
            dir="rtl"
            value={footerCfg.hours_ar}
            onChange={(e) => setFooterCfg({ ...footerCfg, hours_ar: e.target.value })}
            placeholder={tr("Horaires (AR)", "أوقات العمل (عربية)")}
            aria-label={tr("Horaires (AR)", "أوقات العمل (عربية)")}
          />
        </div>
        <div className="flex flex-wrap gap-4 text-xs">
          {(
            [
              ["show_newsletter", tr("Newsletter", "النشرة البريدية")],
              ["show_account_col", tr("Colonne Mon compte", "عمود حسابي")],
              ["show_links_col", tr("Colonne Liens utiles", "عمود الروابط")],
              ["show_contact_col", tr("Colonne Contact", "عمود التواصل")],
            ] as const
          ).map(([k, lbl]) => (
            <label key={k} className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={footerCfg[k]}
                onChange={(e) => setFooterCfg({ ...footerCfg, [k]: e.target.checked })}
              />
              {lbl}
            </label>
          ))}
        </div>
        <Button
          type="button"
          size="sm"
          disabled={saveFooter.isPending}
          onClick={() => saveFooter.mutate()}
        >
          {tr("Enregistrer le pied de page", "حفظ أسفل الصفحة")}
        </Button>
      </div>
    </section>
  );
}
