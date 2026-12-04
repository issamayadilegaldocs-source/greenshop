import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

const FOLDERS = ["products", "categories", "home"] as const;
const PAGE = 48;

/** Read only on purpose: without storage backups, deleting a file cannot be undone. */
export function MediaLibrary() {
  const { tr } = useI18n();
  const [folder, setFolder] = useState<(typeof FOLDERS)[number]>("products");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const q = useQuery({
    queryKey: ["admin", "media", folder, search, page],
    queryFn: async () => {
      const bucket = supabase.storage.from("catalog");
      const { data: files, error } = await bucket.list(folder, {
        limit: PAGE,
        offset: page * PAGE,
        search,
        sortBy: { column: "created_at", order: "desc" },
      });
      if (error) throw error;
      const paths = files.filter((f) => f.id).map((f) => `${folder}/${f.name}`);
      if (!paths.length) return [];
      const [links, usage] = await Promise.all([
        bucket.createSignedUrls(paths, 3600),
        supabase.rpc("media_usage", { _paths: paths }),
      ]);
      if (links.error) throw links.error;
      if (usage.error) throw usage.error;
      return paths.map((path, i) => ({
        path,
        url: links.data[i]?.signedUrl ?? "",
        size: Number(files.find((f) => `${folder}/${f.name}` === path)?.metadata?.["size"] ?? 0),
        used: usage.data.filter((u) => u.path === path).map((u) => u.location),
      }));
    },
  });
  const copy = async (path: string) => {
    const { data, error } = await supabase.storage
      .from("catalog")
      .createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
    if (error) {
      toast.error(dbErrorMessage(error));
      return;
    }
    await navigator.clipboard.writeText(data.signedUrl);
    toast.success(tr("Lien copié", "تم نسخ الرابط"));
  };
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5 text-sm">
      <h2 className="text-base font-semibold">{tr("Médiathèque", "مكتبة الصور")}</h2>
      <div className="flex flex-wrap gap-2">
        <select
          className="h-9 rounded-md border bg-background px-2"
          value={folder}
          aria-label={tr("Dossier", "المجلد")}
          onChange={(e) => {
            setFolder(e.target.value as (typeof FOLDERS)[number]);
            setPage(0);
          }}
        >
          <option value="products">{tr("Produits", "المنتجات")}</option>
          <option value="categories">{tr("Catégories", "الأصناف")}</option>
          <option value="home">{tr("Accueil", "الرئيسية")}</option>
        </select>
        <Input
          className="h-9 max-w-56"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
          placeholder={tr("Nom du fichier", "اسم الملف")}
          aria-label={tr("Nom du fichier", "اسم الملف")}
        />
      </div>
      {q.error ? (
        <p className="text-destructive">{dbErrorMessage(q.error)}</p>
      ) : !q.data ? (
        <p className="text-muted-foreground">{tr("Chargement…", "جارٍ التحميل…")}</p>
      ) : !q.data.length ? (
        <p className="text-muted-foreground">{tr("Aucun fichier.", "لا توجد ملفات.")}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {q.data.map((m) => (
            <li key={m.path} className="space-y-1 rounded-lg border p-2">
              <img
                src={m.url}
                alt=""
                loading="lazy"
                className="aspect-square w-full rounded object-cover"
              />
              <p className="truncate text-xs" dir="ltr">
                {m.path.split("/")[1]} · {Math.round(m.size / 1024)} Ko
              </p>
              <Badge variant={m.used.length ? "secondary" : "outline"} title={m.used.join(", ")}>
                {m.used.length
                  ? `${tr("Utilisé", "مستعمل")} (${m.used.length})`
                  : tr("Aucun usage trouvé", "لم يُعثر على استعمال")}
              </Badge>
              {m.used.length > 0 && (
                <p className="break-words text-xs text-muted-foreground" dir="ltr">
                  {m.used.join(", ")}
                </p>
              )}
              <Button size="sm" variant="outline" onClick={() => copy(m.path)}>
                {tr("Copier le lien", "نسخ الرابط")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={!page} onClick={() => setPage(page - 1)}>
          {tr("Précédent", "السابق")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={(q.data?.length ?? 0) < PAGE}
          onClick={() => setPage(page + 1)}
        >
          {tr("Suivant", "التالي")}
        </Button>
      </div>
    </section>
  );
}
