import { useAuth } from "@/hooks/use-auth";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Crop, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { CropAspect } from "@/lib/image-transform";
import { uploadCatalogImage } from "@/lib/storage";

const FOLDERS = ["products", "categories", "home"] as const;
const PAGE = 48;

/** Read only on purpose: without storage backups, deleting a file cannot be undone. */
export function MediaLibrary() {
  const { tr } = useI18n();
  const { isAdmin } = useAuth();
  const [folder, setFolder] = useState<(typeof FOLDERS)[number]>("products");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [cropAspect, setCropAspect] = useState<CropAspect>("original");
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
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
      const [links, usage, meta] = await Promise.all([
        bucket.createSignedUrls(paths, 3600),
        supabase.rpc("media_usage", { _paths: paths }),
        supabase.from("media_meta").select("path, alt_fr, alt_ar, tags, rights").in("path", paths),
      ]);
      const metaByPath = new Map((meta.data ?? []).map((m) => [m.path, m]));
      if (links.error) throw links.error;
      if (usage.error) throw usage.error;
      return paths.map((path, i) => ({
        path,
        url: links.data[i]?.signedUrl ?? "",
        size: Number(files.find((f) => `${folder}/${f.name}` === path)?.metadata?.["size"] ?? 0),
        used: usage.data.filter((u) => u.path === path).map((u) => u.location),
        meta: metaByPath.get(path) ?? null,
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
        {isAdmin && (
          <div className="ms-auto flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Crop className="h-3.5 w-3.5" />
              <select
                className="h-9 rounded-md border bg-background px-2 text-xs text-foreground"
                value={cropAspect}
                aria-label={tr("Recadrage avant envoi", "قص الصورة قبل الرفع")}
                onChange={(e) => setCropAspect(e.target.value as CropAspect)}
              >
                <option value="original">
                  {tr("Format original (AVIF/WebP)", "الحجم الأصلي (AVIF/WebP)")}
                </option>
                <option value="1:1">{tr("Recadrer 1:1 (Carré produit)", "قص 1:1 (مربع)")}</option>
                <option value="4:3">{tr("Recadrer 4:3 (Catalogue)", "قص 4:3")}</option>
                <option value="3:4">{tr("Recadrer 3:4 (Portrait)", "قص 3:4 (عمودي)")}</option>
                <option value="16:9">{tr("Recadrer 16:9 (Bannière)", "قص 16:9 (لافتة)")}</option>
              </select>
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setUploading(true);
                try {
                  await uploadCatalogImage(file, folder, cropAspect);
                  toast.success(
                    tr(
                      "Image recadrée et optimisée (AVIF/WebP) ajoutée",
                      "تم قص الصورة وتحسينها (AVIF/WebP) وإضافتها",
                    ),
                  );
                  await q.refetch();
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : dbErrorMessage(err));
                } finally {
                  setUploading(false);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }
              }}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="me-1.5 h-3.5 w-3.5" />
              {uploading
                ? tr("Optimisation…", "جارٍ التحسين…")
                : tr("Importer (AVIF/WebP)", "رفع (AVIF/WebP)")}
            </Button>
          </div>
        )}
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
              {m.meta?.tags?.length ? (
                <p className="truncate text-xs text-muted-foreground">{m.meta.tags.join(" · ")}</p>
              ) : null}
              {isAdmin && (
                <MediaMetaForm path={m.path} initial={m.meta} onSaved={() => q.refetch()} />
              )}
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="outline" onClick={() => copy(m.path)}>
                  {tr("Copier le lien", "نسخ الرابط")}
                </Button>
                {isAdmin && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={async () => {
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      const { data, error } = await (supabase as any).rpc(
                        "check_media_usage_before_delete",
                        { _url: m.path },
                      );
                      if (error) {
                        toast.error(error.message);
                        return;
                      }
                      const u = data as {
                        in_use?: boolean;
                        product_images?: number;
                        campaigns?: number;
                      } | null;
                      if (u?.in_use) {
                        toast.error(
                          tr(
                            `Média utilisé (${u.product_images ?? 0} produit(s), ${u.campaigns ?? 0} catégorie(s)) : suppression bloquée.`,
                            `الملف مستخدم (${u.product_images ?? 0} منتج) — لا يمكن الحذف.`,
                          ),
                        );
                        return;
                      }
                      if (window.confirm(tr("Supprimer ce média ?", "حذف هذا الملف؟"))) {
                        await supabase.storage.from("catalog").remove([m.path]);
                        toast.success(tr("Média supprimé", "تم حذف الملف"));
                        void q.refetch();
                      }
                    }}
                  >
                    {tr("Supprimer", "حذف")}
                  </Button>
                )}
              </div>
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

type Meta = { alt_fr: string | null; alt_ar: string | null; tags: string[]; rights: string | null };

/** ALT text, tags and rights of one file. Admins only. */
function MediaMetaForm({
  path,
  initial,
  onSaved,
}: {
  path: string;
  initial: Meta | null;
  onSaved: () => void;
}) {
  const { tr } = useI18n();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({
    alt_fr: initial?.alt_fr ?? "",
    alt_ar: initial?.alt_ar ?? "",
    tags: (initial?.tags ?? []).join(", "),
    rights: initial?.rights ?? "",
  });
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("media_meta").upsert({
        path,
        alt_fr: draft.alt_fr.trim() || null,
        alt_ar: draft.alt_ar.trim() || null,
        tags: draft.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 20),
        rights: draft.rights.trim() || null,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setOpen(false);
      onSaved();
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  if (!open)
    return (
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        {tr("ALT et tags", "نص بديل ووسوم")}
      </Button>
    );
  return (
    <div className="space-y-1">
      <Input
        value={draft.alt_fr}
        maxLength={200}
        placeholder="ALT (FR)"
        aria-label="ALT (FR)"
        onChange={(e) => setDraft({ ...draft, alt_fr: e.target.value })}
      />
      <Input
        dir="rtl"
        value={draft.alt_ar}
        maxLength={200}
        placeholder="ALT (AR)"
        aria-label="ALT (AR)"
        onChange={(e) => setDraft({ ...draft, alt_ar: e.target.value })}
      />
      <Input
        value={draft.tags}
        placeholder={tr("Tags, séparés par des virgules", "وسوم مفصولة بفواصل")}
        aria-label={tr("Tags", "الوسوم")}
        onChange={(e) => setDraft({ ...draft, tags: e.target.value })}
      />
      <Input
        value={draft.rights}
        maxLength={200}
        placeholder={tr("Droits d'utilisation", "حقوق الاستعمال")}
        aria-label={tr("Droits", "الحقوق")}
        onChange={(e) => setDraft({ ...draft, rights: e.target.value })}
      />
      <Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}>
        {tr("Enregistrer", "حفظ")}
      </Button>
    </div>
  );
}
