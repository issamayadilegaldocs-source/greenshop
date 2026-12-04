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

const DEVICES = ["desktop", "tablet", "mobile"] as const;
const EMPTY = {
  title_fr: "",
  title_ar: "",
  body_fr: "",
  body_ar: "",
  cta_label_fr: "",
  cta_label_ar: "",
  cta_href: "",
  starts_at: "",
  ends_at: "",
  show_once: true,
  devices: [...DEVICES] as string[],
};

/** Pop-ups and announcements for visitors: create, schedule, switch off, delete. */
export function PopupsCard() {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const list = useQuery({
    queryKey: ["admin", "popups"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("site_popups")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const refresh = async () => {
    await purgeStorefrontCache({ data: { tags: ["settings"] } }).catch(() => undefined);
    qc.invalidateQueries({ queryKey: ["admin", "popups"] });
    qc.invalidateQueries({ queryKey: ["public", "popups"] });
  };
  const run = useMutation({
    mutationFn: async (
      op: { add: true } | { id: string; active: boolean } | { id: string; remove: true },
    ) => {
      if ("add" in op) {
        const { error } = await supabase.from("site_popups").insert({
          title_fr: form.title_fr.trim(),
          title_ar: form.title_ar.trim(),
          body_fr: form.body_fr.trim(),
          body_ar: form.body_ar.trim(),
          cta_label_fr: form.cta_label_fr.trim() || null,
          cta_label_ar: form.cta_label_ar.trim() || null,
          cta_href: form.cta_href.trim() || null,
          starts_at: form.starts_at ? new Date(form.starts_at).toISOString() : null,
          ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : null,
          show_once: form.show_once,
          devices: form.devices as ("desktop" | "tablet" | "mobile")[],
        });
        if (error) throw error;
        return;
      }
      if ("remove" in op) {
        const { error } = await supabase.from("site_popups").delete().eq("id", op.id);
        if (error) throw error;
        return;
      }
      const { error } = await supabase
        .from("site_popups")
        .update({ is_active: op.active })
        .eq("id", op.id);
      if (error) throw error;
    },
    onSuccess: (_, op) => {
      if ("add" in op) setForm(EMPTY);
      refresh();
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  const field = (key: keyof typeof EMPTY, label: string, multiline = false) =>
    multiline ? (
      <Textarea
        value={form[key] as string}
        placeholder={label}
        aria-label={label}
        dir={key.endsWith("_ar") ? "rtl" : "ltr"}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
    ) : (
      <Input
        value={form[key] as string}
        placeholder={label}
        aria-label={label}
        dir={key.endsWith("_ar") ? "rtl" : "ltr"}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
    );
  return (
    <section className="space-y-4 rounded-xl border bg-card p-4 text-sm">
      <h2 className="font-semibold">{tr("Pop-ups et annonces", "النوافذ المنبثقة والإعلانات")}</h2>
      <form
        className="grid gap-2 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          run.mutate({ add: true });
        }}
      >
        {field("title_fr", "Titre (FR)")}
        {field("title_ar", "Titre (AR)")}
        <div className="md:col-span-2">{field("body_fr", "Texte (FR)", true)}</div>
        <div className="md:col-span-2">{field("body_ar", "Texte (AR)", true)}</div>
        {field("cta_label_fr", "Bouton (FR, facultatif)")}
        {field("cta_label_ar", "Bouton (AR, facultatif)")}
        {field("cta_href", "Lien du bouton (/page ou https://…)")}
        <div className="flex gap-2">
          <Input
            type="datetime-local"
            aria-label={tr("Début", "البداية")}
            value={form.starts_at}
            onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
          />
          <Input
            type="datetime-local"
            aria-label={tr("Fin", "النهاية")}
            value={form.ends_at}
            onChange={(e) => setForm({ ...form, ends_at: e.target.value })}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {DEVICES.map((d) => (
            <label key={d} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={form.devices.includes(d)}
                onChange={(e) =>
                  setForm({
                    ...form,
                    devices: e.target.checked
                      ? [...form.devices, d]
                      : form.devices.filter((x) => x !== d),
                  })
                }
              />
              {d}
            </label>
          ))}
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={form.show_once}
              onChange={(e) => setForm({ ...form, show_once: e.target.checked })}
            />
            {tr("Une fois par session", "مرة واحدة في الجلسة")}
          </label>
        </div>
        <div className="md:col-span-2">
          <Button
            type="submit"
            disabled={
              run.isPending ||
              !form.title_fr.trim() ||
              !form.title_ar.trim() ||
              !form.devices.length
            }
          >
            {tr("Ajouter", "إضافة")}
          </Button>
        </div>
      </form>
      {list.error ? (
        <p className="text-destructive">{dbErrorMessage(list.error)}</p>
      ) : (
        <ul className="divide-y">
          {list.data?.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="min-w-0 flex-1 truncate">
                {p.title_fr} · {p.devices.join(", ")}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={run.isPending}
                onClick={() => run.mutate({ id: p.id, active: !p.is_active })}
              >
                {p.is_active ? tr("Désactiver", "تعطيل") : tr("Activer", "تفعيل")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={run.isPending}
                onClick={() => run.mutate({ id: p.id, remove: true })}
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
