import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

const EMPTY = {
  code: "",
  kind: "article",
  title_fr: "",
  title_ar: "",
  body_fr: "",
  body_ar: "",
  is_active: true,
};

/** Reply templates and internal articles, searchable; written by whoever manages customers. */
export function SupportLibrary() {
  const { tr, locale } = useI18n();
  const { can, isAdmin } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<typeof EMPTY | null>(null);
  const editable = isAdmin || can("customers.manage");
  const q = useQuery({
    queryKey: ["admin", "support", "library"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("support_reply_templates")
        .select("code, kind, title_fr, title_ar, body_fr, body_ar, is_active")
        .order("kind")
        .order("display_order");
      if (error) throw error;
      return data;
    },
  });
  const save = useMutation({
    mutationFn: async (f: typeof EMPTY) => {
      const { error } = await supabase.from("support_reply_templates").upsert({
        ...f,
        code: f.code || `${f.kind}_${crypto.randomUUID().slice(0, 8)}`,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setForm(null);
      qc.invalidateQueries({ queryKey: ["admin", "support"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  const term = search.trim().toLowerCase();
  const rows = q.data?.filter((r) =>
    [r.title_fr, r.title_ar, r.body_fr, r.body_ar].some((v) => v.toLowerCase().includes(term)),
  );
  const field = (key: "title_fr" | "title_ar" | "body_fr" | "body_ar", label: string) => {
    const Control = key.startsWith("body") ? Textarea : Input;
    return (
      <Control
        required
        dir={key.endsWith("ar") ? "rtl" : "ltr"}
        value={form![key]}
        onChange={(e) => setForm({ ...form!, [key]: e.target.value })}
        placeholder={label}
        aria-label={label}
      />
    );
  };
  return (
    <details className="mb-4 rounded-xl border bg-card p-4 text-sm">
      <summary className="cursor-pointer font-semibold">
        {tr("Modèles et base de connaissances", "النماذج وقاعدة المعرفة")}
      </summary>
      <div className="mt-3 space-y-3">
        <div className="flex flex-wrap gap-2">
          <Input
            className="max-w-64"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr("Rechercher", "بحث")}
            aria-label={tr("Rechercher", "بحث")}
          />
          {editable && (
            <Button variant="outline" onClick={() => setForm({ ...EMPTY })}>
              {tr("Nouveau", "جديد")}
            </Button>
          )}
        </div>
        {form && (
          <form
            className="space-y-2 rounded-lg border p-3"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate(form);
            }}
          >
            <select
              className="h-9 rounded-md border bg-background px-2"
              value={form.kind}
              disabled={Boolean(form.code)}
              aria-label={tr("Type", "النوع")}
              onChange={(e) => setForm({ ...form, kind: e.target.value })}
            >
              <option value="article">{tr("Article interne", "مقال داخلي")}</option>
              <option value="reply">{tr("Modèle de réponse", "نموذج رد")}</option>
            </select>
            {field("title_fr", tr("Titre (FR)", "العنوان (فرنسية)"))}
            {field("title_ar", tr("Titre (AR)", "العنوان (عربية)"))}
            {field("body_fr", tr("Texte (FR)", "النص (فرنسية)"))}
            {field("body_ar", tr("Texte (AR)", "النص (عربية)"))}
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
              />
              {tr("Actif", "مفعّل")}
            </label>
            <div className="flex gap-2">
              <Button type="submit" disabled={save.isPending}>
                {tr("Enregistrer", "حفظ")}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setForm(null)}>
                {tr("Annuler", "إلغاء")}
              </Button>
            </div>
          </form>
        )}
        {q.error ? (
          <p className="text-destructive">{dbErrorMessage(q.error)}</p>
        ) : (
          <ul className="divide-y">
            {rows?.map((r) => (
              <li key={r.code} className="py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">
                    {r.kind === "article" ? tr("Article", "مقال") : tr("Modèle", "نموذج")}
                  </Badge>
                  <span className="min-w-0 flex-1 font-medium">
                    {locale === "ar" ? r.title_ar : r.title_fr}
                    {!r.is_active && ` · ${tr("inactif", "غير مفعّل")}`}
                  </span>
                  {editable && (
                    <Button size="sm" variant="ghost" onClick={() => setForm({ ...r })}>
                      {tr("Modifier", "تعديل")}
                    </Button>
                  )}
                </div>
                <p className="whitespace-pre-line text-muted-foreground">
                  {locale === "ar" ? r.body_ar : r.body_fr}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
