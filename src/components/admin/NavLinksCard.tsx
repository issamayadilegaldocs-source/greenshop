import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { purgeStorefrontCache } from "@/lib/cache/cache.functions";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

const EMPTY = { location: "footer", label_fr: "", label_ar: "", href: "/", display_order: 0 };

export function NavLinksCard() {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY);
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
    </section>
  );
}
