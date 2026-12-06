import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage } from "@/lib/format";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;
const tbl = (name: string) => sb.from(name);

/** B7: Lists recorded product import batches and allows rollback via rollback_product_import_batch. */
export function ImportRollbackPanel() {
  const { locale, tr } = useI18n();
  const qc = useQueryClient();

  const q = useQuery({
    queryKey: ["admin", "product-import-batches"],
    queryFn: async () => {
      const { data, error } = await tbl("product_import_batches")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) return [];
      return (data ?? []) as Array<{
        id: string;
        filename: string;
        row_count: number;
        rolled_back_at: string | null;
        created_at: string;
      }>;
    },
  });

  const rollbackMut = useMutation({
    mutationFn: async (batchId: string) => {
      const { data, error } = await sb.rpc("rollback_product_import_batch", {
        _batch_id: batchId,
      });
      if (error) throw error;
      return data as {
        deleted?: number;
        archived?: number;
        restored?: number;
        conflicts?: Array<{ entity: string; entity_id: string; reason: string }>;
      };
    },
    onSuccess: (res) => {
      const conflictsCount = res?.conflicts?.length ?? 0;
      toast.success(
        tr(
          `Import annulé (${res?.deleted ?? 0} supprimés, ${res?.archived ?? 0} archivés, ${res?.restored ?? 0} restaurés${conflictsCount > 0 ? `, ${conflictsCount} conflit(s) conservé(s)` : ""})`,
          `تم إلغاء الاستيراد (${res?.deleted ?? 0} محذوف، ${res?.archived ?? 0} مؤرشف، ${res?.restored ?? 0} مستعاد${conflictsCount > 0 ? `، ${conflictsCount} تعارض` : ""})`,
        ),
      );
      if (conflictsCount > 0) {
        toast.warning(
          tr(
            `${conflictsCount} élément(s) modifié(s) manuellement depuis l'import n'ont pas été écrasés.`,
            `لم يتم استبدال ${conflictsCount} عنصر تم تعديله يدوياً بعد الاستيراد.`,
          ),
        );
      }
      void qc.invalidateQueries({ queryKey: ["admin", "product-import-batches"] });
      void qc.invalidateQueries({ queryKey: ["admin", "products"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const rows = q.data ?? [];
  if (rows.length === 0) return null;

  return (
    <Card className="mb-4">
      <CardHeader className="py-3">
        <CardTitle className="text-sm font-semibold">
          {tr("Historique des imports produits (annulation)", "سجل استيراد المنتجات (الإلغاء)")}
        </CardTitle>
      </CardHeader>
      <CardContent className="divide-y py-0 pb-3 text-xs">
        {rows.map((b) => (
          <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div>
              <p className="font-semibold">
                {b.filename} ({b.row_count} {tr("lignes", "سطر")})
              </p>
              <p className="text-muted-foreground">
                {new Date(b.created_at).toLocaleString(locale === "ar" ? "ar-TN" : "fr-TN")}
              </p>
            </div>
            {b.rolled_back_at ? (
              <Badge variant="secondary">{tr("Annulé", "ملغى")}</Badge>
            ) : (
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 text-xs"
                disabled={rollbackMut.isPending}
                onClick={() => {
                  if (
                    window.confirm(
                      tr(
                        "Annuler cet import ? Les produits non commandés seront supprimés et ceux déjà commandés seront archivés.",
                        "هل تريد إلغاء هذا الاستيراد؟ سيتم حذف المنتجات غير المطلوبة وأرشفة المطلوبة.",
                      ),
                    )
                  ) {
                    rollbackMut.mutate(b.id);
                  }
                }}
              >
                <RotateCcw className="h-3 w-3" />
                {tr("Annuler cet import", "إلغاء هذا الاستيراد")}
              </Button>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
