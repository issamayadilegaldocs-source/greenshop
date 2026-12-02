import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, FileText, Loader2, Paperclip, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  deleteErpAttachment,
  fetchErpAttachments,
  getErpAttachmentSignedUrl,
  uploadErpAttachment,
  type ErpAttachmentDocType,
  type ErpAttachmentEntityType,
  type ErpAttachmentRow,
} from "@/lib/erp/erp-api";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useAdminConfirm } from "@/components/admin/ui";

const DOC_TYPES: { value: ErpAttachmentDocType; fr: string; ar: string }[] = [
  { value: "invoice", fr: "Facture", ar: "فاتورة" },
  { value: "proforma", fr: "Facture proforma", ar: "فاتورة مبدئية" },
  { value: "bl_awb", fr: "B/L ou LTA (AWB)", ar: "بوليصة شحن" },
  { value: "customs_dua", fr: "Déclaration douane (DUA)", ar: "تصريح جمركي" },
  { value: "packing_list", fr: "Packing list / BL", ar: "قائمة تعبئة" },
  { value: "payment_receipt", fr: "Reçu de paiement", ar: "إيصال دفع" },
  { value: "bank_transfer", fr: "Avis de virement", ar: "إشعار تحويل بنكي" },
  { value: "cod_bordereau", fr: "Bordereau COD", ar: "كشف تحصيل COD" },
  { value: "contract", fr: "Contrat / Accord", ar: "عقد" },
  { value: "other", fr: "Autre document", ar: "وثيقة أخرى" },
];

function formatBytes(n: number | null) {
  if (!n || n <= 0) return "";
  if (n < 1024) return `${n} o`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} Ko`;
  return `${(n / (1024 * 1024)).toFixed(1)} Mo`;
}

export function ErpAttachmentsPanel({
  entityType,
  entityId,
  defaultDocType = "invoice",
  readOnly = false,
}: {
  entityType: ErpAttachmentEntityType;
  entityId: string;
  defaultDocType?: ErpAttachmentDocType;
  readOnly?: boolean;
}) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [docType, setDocType] = useState<ErpAttachmentDocType>(defaultDocType);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const qk = ["erp", "attachments", entityType, entityId] as const;
  const listQ = useQuery({
    queryKey: qk,
    queryFn: () => fetchErpAttachments(entityType, entityId),
    enabled: Boolean(entityId),
  });

  const uploadMut = useMutation({
    mutationFn: (file: File) =>
      uploadErpAttachment({
        entity_type: entityType,
        entity_id: entityId,
        doc_type: docType,
        file,
      }),
    onSuccess: () => {
      toast.success(tr("Document archivé avec succès", "تم حفظ الوثيقة بنجاح"));
      qc.invalidateQueries({ queryKey: qk });
      if (fileRef.current) fileRef.current.value = "";
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const { confirm, dialog: confirmDialog } = useAdminConfirm();
  const delMut = useMutation({
    mutationFn: deleteErpAttachment,
    onSuccess: () => {
      toast.success(tr("Document supprimé", "تم حذف الوثيقة"));
      qc.invalidateQueries({ queryKey: qk });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  async function openDocument(row: ErpAttachmentRow) {
    setOpeningId(row.id);
    try {
      const url = await getErpAttachmentSignedUrl(row.storage_path);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      toast.error(dbErrorMessage(e));
    } finally {
      setOpeningId(null);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border bg-muted/20 p-4">
      {confirmDialog}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <Paperclip className="h-4 w-4 text-primary" />
          {tr("Pièces jointes & justificatifs", "الوثائق والمرفقات")} ({listQ.data?.length ?? 0})
        </p>
        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2">
            <Select value={docType} onValueChange={(v) => setDocType(v as ErpAttachmentDocType)}>
              <SelectTrigger className="h-8 w-44 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DOC_TYPES.map((d) => (
                  <SelectItem key={d.value} value={d.value}>
                    {tr(d.fr, d.ar)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.xls,.xlsx,.doc,.docx,.txt"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 15 * 1024 * 1024) {
                  toast.error(
                    tr("Fichier trop volumineux (max 15 Mo)", "حجم الملف أكبر من 15 ميغابايت"),
                  );
                  return;
                }
                uploadMut.mutate(file);
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={uploadMut.isPending}
              onClick={() => fileRef.current?.click()}
            >
              {uploadMut.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              {tr("Joindre un fichier", "إرفاق ملف")}
            </Button>
          </div>
        )}
      </div>

      {listQ.isLoading ? (
        <p className="text-xs text-muted-foreground">{tr("Chargement…", "جارٍ التحميل…")}</p>
      ) : !(listQ.data ?? []).length ? (
        <p className="text-xs text-muted-foreground">
          {tr(
            "Aucun justificatif archivé (PDF, factures, B/L, DUA, reçus bancaires, Excel…).",
            "لا توجد وثائق مرفقة بعد (PDF، فواتير، بوليصة شحن، تصريح جمركي…).",
          )}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border bg-background text-xs">
          {(listQ.data ?? []).map((row) => {
            const label = DOC_TYPES.find((d) => d.value === row.doc_type);
            return (
              <li key={row.id} className="flex items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate font-medium">{row.file_name}</span>
                    <Badge variant="secondary" className="text-[10px]">
                      {label ? tr(label.fr, label.ar) : row.doc_type}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {formatDate(row.created_at, locale)}
                    {row.size_bytes ? ` · ${formatBytes(row.size_bytes)}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    disabled={openingId === row.id}
                    onClick={() => openDocument(row)}
                  >
                    {openingId === row.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ExternalLink className="h-3.5 w-3.5" />
                    )}
                    {tr("Ouvrir", "فتح")}
                  </Button>
                  {!readOnly && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-destructive"
                      disabled={delMut.isPending}
                      onClick={() =>
                        confirm({
                          title: tr("Supprimer ce document ?", "حذف هذه الوثيقة؟"),
                          confirmLabel: tr("Supprimer", "حذف"),
                          destructive: true,
                          requireReason: true,
                          onConfirm: (reason) => delMut.mutate({ id: row.id, reason }),
                        })
                      }
                      aria-label={tr("Supprimer", "حذف")}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
