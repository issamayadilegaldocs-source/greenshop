import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, FolderOpen, ImagePlus, Loader2, Search, Upload } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { uploadCatalogImage } from "@/lib/storage";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const FOLDERS = ["home", "products", "categories"] as const;
type Folder = (typeof FOLDERS)[number];

export function MediaPickerDialog({
  open,
  onOpenChange,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (url: string) => void;
}) {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const [folder, setFolder] = useState<Folder>("home");
  const [search, setSearch] = useState("");
  const [pickingPath, setPickingPath] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const q = useQuery({
    queryKey: ["admin", "media-picker", folder, search],
    enabled: open,
    queryFn: async () => {
      const bucket = supabase.storage.from("catalog");
      const { data: files, error } = await bucket.list(folder, {
        limit: 48,
        ...(search.trim() ? { search: search.trim() } : {}),
        sortBy: { column: "created_at", order: "desc" },
      });
      if (error) throw error;
      const paths = (files ?? []).filter((f) => f.id).map((f) => `${folder}/${f.name}`);
      if (!paths.length) return [];
      const { data: links, error: lErr } = await bucket.createSignedUrls(paths, 3600);
      if (lErr) throw lErr;
      return paths.map((path, i) => ({
        path,
        name: path.split("/").pop() ?? path,
        previewUrl: links[i]?.signedUrl ?? "",
      }));
    },
  });

  const upload = useMutation({
    mutationFn: (file: File) => uploadCatalogImage(file, "home"),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["admin", "media-picker"] });
      toast.success(tr("Image importée", "تم رفع الصورة"));
      onSelect(res.url);
      onOpenChange(false);
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  async function pickExisting(path: string) {
    setPickingPath(path);
    try {
      // Long-lived signed URL (10 years) matching uploadCatalogImage & MediaLibrary convention
      const { data, error } = await supabase.storage
        .from("catalog")
        .createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
      if (error) throw error;
      onSelect(data.signedUrl);
      onOpenChange(false);
    } catch (e) {
      toast.error(dbErrorMessage(e));
    } finally {
      setPickingPath(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] max-w-3xl flex-col gap-4">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderOpen className="h-4 w-4 text-primary" />
            {tr("Choisir ou importer une image", "اختر أو ارفع صورة")}
          </DialogTitle>
        </DialogHeader>

        {/* Top bar: folder pills + search + upload */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border bg-muted/40 p-0.5">
            {(
              [
                ["home", tr("Accueil", "الرئيسية")],
                ["products", tr("Produits", "المنتجات")],
                ["categories", tr("Catégories", "الأقسام")],
              ] as const
            ).map(([f, label]) => (
              <button
                key={f}
                type="button"
                onClick={() => setFolder(f)}
                className={cn(
                  "rounded-md px-3 py-1 text-xs font-medium transition",
                  folder === f
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[160px] flex-1">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr("Rechercher un fichier…", "ابحث عن ملف…")}
              className="h-8 ps-8 text-xs"
            />
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) upload.mutate(file);
              e.target.value = "";
            }}
          />
          <Button
            type="button"
            size="sm"
            disabled={upload.isPending}
            onClick={() => fileRef.current?.click()}
            className="h-8 gap-1.5 text-xs"
          >
            {upload.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            {tr("Importer depuis l'appareil", "رفع من جهازك")}
          </Button>
        </div>

        {/* Grid of existing media */}
        <div className="min-h-[260px] flex-1 overflow-y-auto rounded-xl border bg-muted/20 p-3">
          {q.isLoading ? (
            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="aspect-video animate-pulse rounded-lg bg-muted" />
              ))}
            </div>
          ) : (q.data ?? []).length === 0 ? (
            <div className="flex h-56 flex-col items-center justify-center gap-2 text-center text-xs text-muted-foreground">
              <ImagePlus className="h-8 w-8 opacity-40" />
              <p>{tr("Aucune image dans ce dossier.", "لا توجد صور في هذا المجلد.")}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => fileRef.current?.click()}
              >
                {tr("Importer votre première image", "ارفع أول صورة")}
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
              {(q.data ?? []).map((item) => {
                const busy = pickingPath === item.path;
                return (
                  <button
                    key={item.path}
                    type="button"
                    disabled={Boolean(pickingPath)}
                    onClick={() => pickExisting(item.path)}
                    className="group relative overflow-hidden rounded-lg border bg-card text-start transition hover:border-primary hover:ring-2 hover:ring-primary/20"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-muted">
                      <img
                        src={item.previewUrl}
                        alt={item.name}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    </div>
                    <p className="truncate px-2 py-1.5 text-[11px] text-muted-foreground">
                      {item.name}
                    </p>
                    <span className="absolute end-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-primary text-primary-foreground opacity-0 shadow-sm transition group-hover:opacity-100">
                      {busy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
