import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  computeStatementHash,
  fetchCodStatementImports,
  importCodStatementRpc,
  parseCodStatementCsv,
  type CodStatementInputLine,
} from "@/lib/ops/cod-statement";
import type { DeliveryProviderRow } from "@/lib/ops/ops-api";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export function CodStatementImportPanel({ providers }: { providers: DeliveryProviderRow[] }) {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();

  const [providerId, setProviderId] = useState<string>(providers[0]?.id ?? "");
  const [statementRef, setStatementRef] = useState("");
  const [statementDate, setStatementDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [fileName, setFileName] = useState("");
  const [fileHash, setFileHash] = useState("");
  const [previewLines, setPreviewLines] = useState<CodStatementInputLine[]>([]);
  const [parseErrors, setParseErrors] = useState<string[]>([]);

  const importsQ = useQuery({
    queryKey: ["ops", "cod-statement-imports"],
    queryFn: fetchCodStatementImports,
  });

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setParseErrors([]);
    setPreviewLines([]);

    try {
      if (file.name.toLowerCase().endsWith(".xlsx")) {
        const { readSheet } = await import("read-excel-file/browser");
        const rows = (await readSheet(file)) as unknown[][];
        const csvText = rows
          .map((r) => r.map((cell) => String(cell ?? "").replace(/;/g, ",")).join(";"))
          .join("\n");
        const parsed = parseCodStatementCsv(csvText);
        setPreviewLines(parsed.lines);
        setParseErrors(parsed.errors);
        setFileHash(computeStatementHash(`${file.name}:${csvText}`));
      } else {
        const text = await file.text();
        const parsed = parseCodStatementCsv(text);
        setPreviewLines(parsed.lines);
        setParseErrors(parsed.errors);
        setFileHash(parsed.fileHash);
      }
      if (!statementRef) {
        setStatementRef(file.name.replace(/\.[^.]+$/, "").slice(0, 40));
      }
    } catch (err) {
      toast.error(dbErrorMessage(err));
    }
  };

  const importMut = useMutation({
    mutationFn: () =>
      importCodStatementRpc({
        providerId: providerId || null,
        statementRef: statementRef || fileName,
        fileName,
        fileHash,
        statementDate,
        lines: previewLines,
      }),
    onSuccess: (res) => {
      toast.success(
        tr(
          `Relevé importé : ${res.matched_rows} rapprochées, ${res.partial_rows} partielles, ${res.disputed_rows} litiges, ${res.unmatched_rows} non rapprochées.`,
          `تم استيراد الكشف: ${res.matched_rows} مطابقة، ${res.partial_rows} جزئية، ${res.disputed_rows} نزاعات، ${res.unmatched_rows} غير مطابقة.`,
        ),
      );
      setPreviewLines([]);
      setFileName("");
      setFileHash("");
      setStatementRef("");
      qc.invalidateQueries({ queryKey: ["ops", "cod-statement-imports"] });
      qc.invalidateQueries({ queryKey: ["ops", "shipments"] });
      qc.invalidateQueries({ queryKey: ["ops", "cod-remittances"] });
    },
    onError: (err) => toast.error(dbErrorMessage(err)),
  });

  return (
    <div className="rounded-xl border bg-card p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-primary" />
            {tr(
              "Import relevé transporteur COD (CSV / XLSX) & Rapprochement (V5)",
              "استيراد كشف الناقل COD (CSV / XLSX) والمطابقة الآلية (V5)",
            )}
          </h3>
          <p className="text-xs text-muted-foreground">
            {tr(
              "Détection anti-doublon par empreinte fichier, règlements partiels, écarts de frais et ouverture de litige.",
              "كشف التكرار، التحويلات الجزئية، فوارق المصاريف وفتح النزاعات تلقائياً.",
            )}
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <div>
          <Label className="text-xs">{tr("Transporteur", "شركة التوصيل")}</Label>
          <Select value={providerId} onValueChange={setProviderId}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder={tr("Choisir…", "اختر…")} />
            </SelectTrigger>
            <SelectContent>
              {providers.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">{tr("Réf. relevé", "مرجع الكشف")}</Label>
          <Input
            value={statementRef}
            onChange={(e) => setStatementRef(e.target.value)}
            placeholder="REL-2026-12"
            className="h-8 text-xs"
          />
        </div>
        <div>
          <Label className="text-xs">{tr("Date relevé", "تاريخ الكشف")}</Label>
          <Input
            type="date"
            value={statementDate}
            onChange={(e) => setStatementDate(e.target.value)}
            className="h-8 text-xs"
          />
        </div>
        <div>
          <Label className="text-xs">{tr("Fichier CSV / XLSX", "ملف CSV / XLSX")}</Label>
          <Input
            type="file"
            accept=".csv,.xlsx"
            onChange={handleFile}
            className="h-8 text-xs cursor-pointer"
          />
        </div>
      </div>

      {parseErrors.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
          <div className="font-semibold flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5" />
            {tr("Anomalies détectées avant import :", "تنبيهات قبل الاستيراد:")}
          </div>
          {parseErrors.slice(0, 5).map((err, i) => (
            <div key={i}>• {err}</div>
          ))}
        </div>
      )}

      {previewLines.length > 0 && (
        <div className="rounded-lg border p-3 space-y-3 bg-muted/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium">
              {tr(
                `Aperçu (${previewLines.length} lignes prêtes — fichier ${fileName})`,
                `معاينة (${previewLines.length} سطر جاهز)`,
              )}
            </span>
            <Button
              size="sm"
              disabled={importMut.isPending}
              onClick={() => importMut.mutate()}
            >
              <Upload className="h-3.5 w-3.5 me-1.5" />
              {tr("Valider & Rapprocher", "تأكيد ومطابقة")}
            </Button>
          </div>
          <div className="overflow-x-auto max-h-44">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-muted-foreground text-start">
                  <th className="py-1 pe-2 text-start">Tracking</th>
                  <th className="py-1 pe-2 text-start">{tr("Commande", "الطلب")}</th>
                  <th className="py-1 pe-2 text-end">COD</th>
                  <th className="py-1 pe-2 text-end">{tr("Frais", "المصاريف")}</th>
                  <th className="py-1 text-end">{tr("Net versé", "الصافي")}</th>
                </tr>
              </thead>
              <tbody>
                {previewLines.slice(0, 8).map((l, idx) => (
                  <tr key={idx} className="border-b last:border-0">
                    <td className="py-1 pe-2 font-mono">{l.tracking_number ?? "—"}</td>
                    <td className="py-1 pe-2 font-mono">{l.order_reference ?? "—"}</td>
                    <td className="py-1 pe-2 text-end">{formatTND(l.statement_amount_tnd)}</td>
                    <td className="py-1 pe-2 text-end">{formatTND(l.carrier_fee_tnd)}</td>
                    <td className="py-1 text-end font-medium">{formatTND(l.net_remitted_tnd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {(importsQ.data ?? []).length > 0 && (
        <div className="space-y-1.5 border-t pt-3">
          <h4 className="text-xs font-semibold text-muted-foreground">
            {tr("Historique des relevés importés", "سجل الكشوفات المستوردة")}
          </h4>
          <div className="space-y-1.5">
            {(importsQ.data ?? []).slice(0, 6).map((imp) => (
              <div
                key={imp.id}
                className="flex flex-wrap items-center justify-between gap-2 text-xs rounded-md border px-2.5 py-1.5"
              >
                <div className="flex items-center gap-2">
                  {imp.status === "reconciled" ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                  )}
                  <span className="font-mono font-medium">{imp.statement_ref}</span>
                  <span className="text-muted-foreground">{formatDate(imp.statement_date, locale)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="secondary">{imp.matched_rows} OK</Badge>
                  {imp.partial_rows > 0 && <Badge variant="outline">{imp.partial_rows} partiel</Badge>}
                  {imp.disputed_rows > 0 && <Badge variant="destructive">{imp.disputed_rows} litige</Badge>}
                  {imp.unmatched_rows > 0 && <Badge variant="outline">{imp.unmatched_rows} non trouvé</Badge>}
                  <span className="font-semibold ms-1">{formatTND(imp.total_net_received_tnd)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
