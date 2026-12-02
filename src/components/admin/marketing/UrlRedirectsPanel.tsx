import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Link2, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

type RedirectRow = {
  id: string;
  source_path: string;
  target_path: string;
  status_code: number;
  is_active: boolean;
  notes: string | null;
  created_at: string;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = () => supabase as any;

export function UrlRedirectsPanel() {
  const { tr } = useI18n();
  const qc = useQueryClient();

  const [sourcePath, setSourcePath] = useState("");
  const [targetPath, setTargetPath] = useState("");
  const [statusCode, setStatusCode] = useState("301");
  const [notes, setNotes] = useState("");

  const listQ = useQuery({
    queryKey: ["seo", "url-redirects"],
    queryFn: async () => {
      const { data, error } = await sb()
        .from("url_redirects")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as RedirectRow[];
    },
  });

  const addMut = useMutation({
    mutationFn: async () => {
      const src = sourcePath.trim().startsWith("/") ? sourcePath.trim() : `/${sourcePath.trim()}`;
      const dst = targetPath.trim();
      if (src.length < 2) throw new Error(tr("Chemin source invalide", "مسار المصدر غير صالح"));
      if (!dst.startsWith("/") && !dst.startsWith("https://")) {
        throw new Error(
          tr("La cible doit commencer par / ou https://", "يجب أن يبدأ الهدف بـ / أو https://"),
        );
      }
      if (src.toLowerCase() === dst.toLowerCase()) {
        throw new Error(tr("Boucle de redirection interdite", "لا يمكن التوجيه لنفس المسار"));
      }
      const { error } = await sb()
        .from("url_redirects")
        .insert({
          source_path: src,
          target_path: dst,
          status_code: Number(statusCode || 301),
          is_active: true,
          notes: notes.trim() || null,
        });
      if (error) throw error;
    },
    onSuccess: () => {
      setSourcePath("");
      setTargetPath("");
      setNotes("");
      toast.success(tr("Redirection SEO ajoutée (active sous 60 s)", "تمت إضافة التوجيه بنجاح"));
      qc.invalidateQueries({ queryKey: ["seo", "url-redirects"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const toggleMut = useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { error } = await sb()
        .from("url_redirects")
        .update({ is_active, updated_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["seo", "url-redirects"] }),
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const delMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await sb().from("url_redirects").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Redirection supprimée", "تم حذف التوجيه"));
      qc.invalidateQueries({ queryKey: ["seo", "url-redirects"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border bg-card p-5 shadow-card">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Link2 className="h-4 w-4 text-primary" />
          {tr("Nouvelle redirection SEO (301 / 302)", "إضافة توجيه SEO جديد (301 / 302)")}
        </h3>
        <p className="mt-1 text-xs text-muted-foreground">
          {tr(
            "Préservez votre référencement lors d'un changement de slug produit, catégorie ou page CMS.",
            "حافظ على ترتيبك في محركات البحث عند تغيير رابط منتج أو فئة أو صفحة.",
          )}
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            addMut.mutate();
          }}
          className="mt-4 grid gap-3 md:grid-cols-[1fr_1fr_110px_auto]"
        >
          <div className="space-y-1">
            <Label className="text-xs">{tr("Ancien chemin (source)", "المسار القديم")}</Label>
            <Input
              dir="ltr"
              required
              placeholder="/product/ancien-slug"
              value={sourcePath}
              onChange={(e) => setSourcePath(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">{tr("Nouvelle destination (cible)", "الرابط الجديد")}</Label>
            <Input
              dir="ltr"
              required
              placeholder="/product/nouveau-slug"
              value={targetPath}
              onChange={(e) => setTargetPath(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">{tr("Code HTTP", "الرمز")}</Label>
            <Select value={statusCode} onValueChange={setStatusCode}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="301">301</SelectItem>
                <SelectItem value="302">302</SelectItem>
                <SelectItem value="307">307</SelectItem>
                <SelectItem value="308">308</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-end">
            <Button type="submit" disabled={addMut.isPending} className="w-full md:w-auto">
              {addMut.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
              {tr("Ajouter", "إضافة")}
            </Button>
          </div>
          <div className="md:col-span-4">
            <Input
              placeholder={tr("Note facultative (ex: Refonte catégorie 2026)", "ملاحظة اختيارية")}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="h-8 text-xs"
            />
          </div>
        </form>
      </div>

      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-start">{tr("Source → Cible", "المصدر ← الهدف")}</th>
                <th className="px-4 py-3 text-center">HTTP</th>
                <th className="px-4 py-3 text-center">{tr("Active", "مفعّل")}</th>
                <th className="px-4 py-3 text-end" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {(listQ.data ?? []).map((r) => (
                <tr key={r.id} className="hover:bg-muted/20">
                  <td className="px-4 py-3">
                    <div
                      className="flex flex-wrap items-center gap-1.5 font-mono text-xs"
                      dir="ltr"
                    >
                      <span className="font-semibold">{r.source_path}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                      <span className="text-primary">{r.target_path}</span>
                    </div>
                    {r.notes && <p className="mt-0.5 text-xs text-muted-foreground">{r.notes}</p>}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <Badge variant="outline" className="font-mono text-xs">
                      {r.status_code}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <Switch
                      checked={r.is_active}
                      onCheckedChange={(checked) =>
                        toggleMut.mutate({ id: r.id, is_active: checked })
                      }
                    />
                  </td>
                  <td className="px-4 py-3 text-end">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-destructive"
                      onClick={() => delMut.mutate(r.id)}
                      aria-label={tr("Supprimer", "حذف")}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </td>
                </tr>
              ))}
              {!(listQ.data ?? []).length && (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-muted-foreground">
                    {tr("Aucune redirection SEO configurée.", "لا توجد توجيهات SEO مضافة بعد.")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
